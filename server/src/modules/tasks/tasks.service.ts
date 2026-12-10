import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { RoleCode } from '@/common/enums/role-code.enum';
import type { JwtPayloadUser } from '@/common/interfaces/jwt-payload-user.interface';
import { buildPaginatedResponse } from '@/common/utils/pagination.util';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';
import {
  Department,
  DepartmentDocument,
} from '@/modules/departments/schemas/department.schema';
import { NotificationsService } from '@/modules/notifications/notifications.service';
import { FieldsService } from '@/modules/fields/fields.service';
import {
  mimeTypeFor,
  parseClassification,
} from '@/modules/uploads/upload-file.utils';
import { Task, TaskAttachment, TaskDocument } from './schemas/task.schema';
import {
  TaskHistory,
  TaskHistoryDocument,
  type FieldChange,
} from './schemas/task-history.schema';
import {
  ApproveExtensionDto,
  ApproveTaskDto,
  CancelTaskDto,
  CommentTaskDto,
  CreateAssignedTaskDto,
  ForwardTaskDto,
  PartDoneDto,
  PartProgressDto,
  ProgressTaskDto,
  RejectExtensionDto,
  ReportDoneDto,
  RequestExtensionDto,
  ReturnTaskDto,
  SaveTaskPartsDto,
  SelfReportDto,
  TaskListQueryDto,
  UpdateAssignedTaskDto,
  WaitingDto,
} from './dto/task.dto';
import {
  BUSINESS_TIMEZONE,
  LABELS,
  type HistoryAction,
  type TaskStatus,
} from './task.constants';

type Person = {
  _id: Types.ObjectId;
  username: string;
  fullName?: string;
  rank?: string;
  position?: string;
  roleAssignments?: Array<{ roleCode?: string }>;
};

/** Người đang thao tác, đọc lại từ CSDL mỗi request (vai trò, Ban, phạm vi). */
export type Actor = {
  id: Types.ObjectId;
  uid: string;
  name: string;
  departmentId: Types.ObjectId;
  isHead: boolean;
  isDeputy: boolean;
  isAssistant: boolean;
  /** Trợ lý do Phó ban này phụ trách (bảng Phân công phụ trách). */
  supervisedIds: Types.ObjectId[];
  supervisorId: Types.ObjectId | null;
};

/** Trường người trả kèm nhiệm vụ - chức vụ + mã vai trò để giao diện gắn nhãn. */
const PERSON_FIELDS =
  'username fullName rank position roleAssignments.roleCode';
const CLOSED: TaskStatus[] = ['COMPLETED', 'CANCELLED'];

function hasRole(
  assignments: Array<{ roleCode?: string }> | undefined,
  role: RoleCode,
): boolean {
  return (assignments ?? []).some((item) => item?.roleCode === role);
}

/** "Đại úy Hoàng Thu Trang" - cách gọi chụp vào lịch sử. */
export function personName(p?: Partial<Person> | null): string {
  if (!p) return '';
  const name = p.fullName?.trim() || p.username || '';
  return p.rank ? `${p.rank} ${name}` : name;
}

/**
 * Ghi chú lịch sử dạng từng dòng "Tên trường: giá trị" - giao diện tô đậm tên
 * trường. Dòng không có giá trị thì bỏ.
 */
function noteLines(...pairs: Array<[string, string | null | undefined]>) {
  return pairs
    .filter(([, value]) => value?.trim())
    .map(([label, value]) => `${label}: ${value!.trim()}`)
    .join('\n');
}

function ymdLabel(ymd?: string | null) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function sameId(
  a?: Types.ObjectId | string | null,
  b?: Types.ObjectId | string | null,
) {
  return Boolean(a && b && String(a) === String(b));
}

/** Năm theo giờ nghiệp vụ (Việt Nam) - mã nhiệm vụ đánh số lại mỗi năm. */
function businessYear(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
  }).format(date);
}

type PartLike = {
  weight: number;
  progress: number;
  confirmedById?: unknown;
};

/** Tiến độ nhiệm vụ = Σ trọng số × tiến độ phần (đề cương DEMO 02). */
function partsProgress(parts: PartLike[]) {
  const sum = parts.reduce((acc, p) => acc + p.weight * p.progress, 0);
  return Math.min(100, Math.round(sum / 100));
}

/** Tiến độ đã xác nhận = Σ trọng số các phần đã được xác nhận xong. */
export function confirmedProgress(parts: PartLike[] = []) {
  return Math.min(
    100,
    parts.reduce((acc, p) => acc + (p.confirmedById ? p.weight : 0), 0),
  );
}

/** Quá hạn: còn mở (đang làm / chờ xác nhận) và hạn hiện hành đã qua. */
function isOverdue(task: { status: TaskStatus; dueDate?: string | null }) {
  return (
    (task.status === 'IN_PROGRESS' || task.status === 'PENDING_CONFIRMATION') &&
    Boolean(task.dueDate) &&
    task.dueDate! < businessToday()
  );
}

/**
 * Trường tính ra trả kèm nhiệm vụ: cờ quá hạn, tình trạng con (dữ liệu cũ suy
 * từ tiến độ), tiến độ đã xác nhận.
 */
function withDerived<
  T extends {
    status: TaskStatus;
    dueDate?: string | null;
    progress: number;
    workState?: string | null;
    parts?: PartLike[];
  },
>(task: T) {
  const workState =
    task.status === 'IN_PROGRESS'
      ? (task.workState ?? (task.progress > 0 ? 'ACTIVE' : 'NOT_STARTED'))
      : null;
  return {
    ...task,
    workState,
    overdue: isOverdue(task),
    confirmedProgress: confirmedProgress(task.parts),
  };
}

/** Hôm nay YYYY-MM-DD theo giờ nghiệp vụ - so với dueDate để biết quá hạn. */
function businessToday(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Nhiệm vụ: giao từ trên xuống, tự khai gửi lên, duyệt 2 cấp, huỷ, lịch sử.
 * Nghiệp vụ theo docs/xac-nhan-nghiep-vu.md (G1–G4, S1–S9, C3, C8, K1, K2).
 */
@Injectable()
export class TasksService {
  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(TaskHistory.name)
    private readonly historyModel: Model<TaskHistoryDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Department.name)
    private readonly departmentModel: Model<DepartmentDocument>,
    private readonly notifications: NotificationsService,
    private readonly fields: FieldsService,
  ) {}

  // ================================================================ đọc

  async list(jwt: JwtPayloadUser, query: TaskListQueryDto) {
    const actor = await this.loadActor(jwt);
    const view = query.view ?? 'mine';
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const and: Record<string, unknown>[] = [
      this.visibility(actor),
      this.viewFilter(actor, view),
    ];
    if (query.status) and.push({ status: query.status });
    if (query.q) {
      const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      and.push({
        $or: [{ code: regex }, { content: regex }, { basis: regex }],
      });
    }
    if (query.type) and.push({ type: query.type });
    if (query.fieldId) and.push({ fieldId: new Types.ObjectId(query.fieldId) });
    if (query.priority) and.push({ priority: query.priority });
    if (query.personId) {
      const person = new Types.ObjectId(query.personId);
      and.push({
        $or: [
          { ownerId: person },
          { handlerId: person },
          { collaboratorIds: person },
        ],
      });
    }
    if (query.dueFrom || query.dueTo) {
      and.push({
        dueDate: {
          ...(query.dueFrom ? { $gte: query.dueFrom } : {}),
          ...(query.dueTo ? { $lte: query.dueTo } : {}),
        },
      });
    }
    if (query.overdue) {
      and.push({
        // Cùng cách tính với nhãn QUÁ HẠN trên giao diện (task-badges.tsx).
        status: { $in: ['IN_PROGRESS', 'PENDING_CONFIRMATION'] },
        dueDate: { $ne: null, $lt: businessToday() },
      });
    }
    if (query.extensionPending) and.push({ extensionRequest: { $ne: null } });
    if (query.workState) {
      // Dữ liệu cũ chưa có workState: 0% là chưa thực hiện, >0% là đang làm.
      const legacy =
        query.workState === 'NOT_STARTED'
          ? [{ workState: null, progress: 0 }]
          : query.workState === 'ACTIVE'
            ? [{ workState: null, progress: { $gt: 0 } }]
            : [];
      and.push({
        status: 'IN_PROGRESS',
        $or: [{ workState: query.workState }, ...legacy],
      });
    }
    const filter = { $and: and };

    const [rows, total] = await Promise.all([
      this.taskModel
        .find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate([
          { path: 'ownerId', select: PERSON_FIELDS },
          { path: 'handlerId', select: PERSON_FIELDS },
          { path: 'collaboratorIds', select: PERSON_FIELDS },
          { path: 'assignerId', select: PERSON_FIELDS },
          { path: 'createdById', select: PERSON_FIELDS },
          { path: 'review.deputyId', select: PERSON_FIELDS },
        ])
        .lean(),
      this.taskModel.countDocuments(filter),
    ]);

    return buildPaginatedResponse(
      rows.map((row) => withDerived(row)),
      total,
      page,
      limit,
    );
  }

  /** Số lượng cho các tab của trang danh sách. */
  async counts(jwt: JwtPayloadUser) {
    const actor = await this.loadActor(jwt);
    const base = this.visibility(actor);
    const count = (view: 'mine' | 'assigned' | 'review' | 'all') =>
      this.taskModel.countDocuments({
        $and: [base, this.viewFilter(actor, view)],
      });
    const [mine, assigned, review, all] = await Promise.all([
      count('mine'),
      actor.isHead || actor.isDeputy ? count('assigned') : 0,
      actor.isHead || actor.isDeputy ? count('review') : 0,
      actor.isHead || actor.isDeputy ? count('all') : 0,
    ]);
    return { message: 'OK', data: { mine, assigned, review, all } };
  }

  async detail(jwt: JwtPayloadUser, id: string) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    // Tính quyền TRƯỚC populate: sau populate các trường id thành object
    // người, so "có phải người lập / người giao" sẽ luôn sai.
    const can = this.capabilities(actor, task);
    await task.populate([
      { path: 'ownerId', select: PERSON_FIELDS },
      { path: 'handlerId', select: PERSON_FIELDS },
      { path: 'forwardedById', select: PERSON_FIELDS },
      { path: 'collaboratorIds', select: PERSON_FIELDS },
      { path: 'assignerId', select: PERSON_FIELDS },
      { path: 'createdById', select: PERSON_FIELDS },
      { path: 'review.deputyId', select: PERSON_FIELDS },
      { path: 'approvedById', select: PERSON_FIELDS },
      { path: 'confirmedById', select: PERSON_FIELDS },
      { path: 'extensionRequest.byId', select: PERSON_FIELDS },
    ]);
    const history = await this.historyModel
      .find({ taskId: task._id })
      .sort({ at: 1, _id: 1 })
      .lean();
    return {
      message: 'OK',
      data: {
        task: withDerived(task.toObject()),
        history,
        can,
      },
    };
  }

  /**
   * Người được chọn làm chủ trì / phối hợp.
   * - Giao việc: Trưởng ban chọn mọi Phó ban, trợ lý trong Ban (G2, G3); Phó
   *   ban chỉ chọn trợ lý mình phụ trách (G4).
   * - Tự khai: phối hợp là ai trong Ban cũng được (trừ chính mình).
   */
  async people(
    jwt: JwtPayloadUser,
    purpose: 'assign' | 'self-report' | 'forward',
  ) {
    const actor = await this.loadActor(jwt);
    const members = await this.departmentMembers(actor.departmentId);
    let list: Person[];
    if (purpose === 'forward') {
      // Chuyển tiếp: chỉ trợ lý trong bảng Phân công phụ trách của mình.
      const scope = new Set(actor.supervisedIds.map(String));
      list = members.filter((m) => scope.has(String(m._id)));
    } else if (purpose === 'assign') {
      if (actor.isHead) {
        list = members.filter(
          (m) =>
            hasRole(m.roleAssignments, RoleCode.DEPUTY) ||
            hasRole(m.roleAssignments, RoleCode.ASSISTANT),
        );
      } else if (actor.isDeputy) {
        const scope = new Set(actor.supervisedIds.map(String));
        list = members.filter((m) => scope.has(String(m._id)));
      } else {
        list = [];
      }
    } else {
      list = members.filter(
        (m) =>
          !sameId(m._id, actor.id) &&
          (hasRole(m.roleAssignments, RoleCode.DEPUTY) ||
            hasRole(m.roleAssignments, RoleCode.ASSISTANT)),
      );
    }
    return {
      message: 'OK',
      data: list
        .map((m) => ({
          id: String(m._id),
          username: m.username,
          name: personName(m),
          role: hasRole(m.roleAssignments, RoleCode.DEPUTY)
            ? 'DEPUTY'
            : 'ASSISTANT',
          position: m.position?.trim() ?? '',
        }))
        // Phó ban lên trước, rồi trợ lý - theo thứ bậc trong Ban; cùng chức vụ
        // thì xếp theo tên.
        .sort((a, b) =>
          a.role === b.role
            ? a.name.localeCompare(b.name, 'vi')
            : a.role === 'DEPUTY'
              ? -1
              : 1,
        ),
    };
  }

  // ================================================== luồng giao xuống

  async createAssigned(jwt: JwtPayloadUser, dto: CreateAssignedTaskDto) {
    const actor = await this.loadActor(jwt);
    if (!actor.isHead && !actor.isDeputy) {
      throw new ForbiddenException(
        'Chỉ Trưởng ban, Phó ban được giao nhiệm vụ.',
      );
    }
    const { ownerId, collaboratorIds } = await this.assertAssignees(
      actor,
      dto.ownerId,
      dto.collaboratorIds ?? [],
    );
    this.assertDates(dto.startDate, dto.dueDate);
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );

    const task = await this.taskModel.create({
      code: await this.nextCode(actor.departmentId),
      departmentId: actor.departmentId,
      source: 'ASSIGNED',
      content: dto.content,
      basis: dto.basis ?? '',
      fieldId: await this.fields.assertUsable(dto.fieldId),
      output: dto.output ?? '',
      type: dto.type,
      priority: dto.priority,
      createdById: actor.id,
      assignerId: actor.id,
      ownerId,
      handlerId: ownerId,
      collaboratorIds,
      startDate: dto.startDate ?? null,
      dueDate: dto.dueDate,
      originalDueDate: dto.dueDate,
      assignedAt: new Date(),
      status: 'IN_PROGRESS',
      workState: 'NOT_STARTED',
      attachments,
    });
    await this.log(
      task,
      actor,
      'CREATED',
      noteLines(
        ['Chủ trì', await this.nameOf(ownerId)],
        [
          'Phối hợp',
          (await Promise.all(collaboratorIds.map((c) => this.nameOf(c)))).join(
            ', ',
          ),
        ],
      ),
    );

    await this.notifications.notify(
      [
        {
          userId: ownerId,
          kind: 'INCOMING',
          title: `Nhiệm vụ mới ${task.code}`,
          body: `${actor.name} giao bạn chủ trì: ${task.content}`,
          href: `/tasks/${String(task._id)}`,
        },
        ...collaboratorIds.map((id) => ({
          userId: id,
          kind: 'INFORM' as const,
          title: `Phối hợp nhiệm vụ ${task.code}`,
          body: `${actor.name} giao bạn phối hợp: ${task.content}`,
          href: `/tasks/${String(task._id)}`,
        })),
      ],
      { skipUserId: actor.id },
    );
    return {
      message: 'Đã giao nhiệm vụ.',
      data: { id: String(task._id), code: task.code },
    };
  }

  async updateAssigned(
    jwt: JwtPayloadUser,
    id: string,
    dto: UpdateAssignedTaskDto,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).edit || task.source !== 'ASSIGNED') {
      throw new ForbiddenException('Bạn không sửa được nhiệm vụ này.');
    }
    const before = await this.snapshot(task);

    if (dto.ownerId !== undefined || dto.collaboratorIds !== undefined) {
      const people = await this.assertAssignees(
        actor,
        dto.ownerId ?? String(task.ownerId),
        dto.collaboratorIds ?? task.collaboratorIds.map(String),
      );
      if (!sameId(task.ownerId, people.ownerId)) {
        // Đổi chủ trì thì quyền xử lý chính về chủ trì mới, bỏ chuyển tiếp cũ.
        const previous = this.handlerOf(task);
        if (!sameId(previous, task.ownerId)) {
          task.formerHandlerIds = [...(task.formerHandlerIds ?? []), previous];
        }
        task.handlerId = people.ownerId;
        task.forwardedById = null;
      }
      task.ownerId = people.ownerId;
      task.collaboratorIds = people.collaboratorIds.filter(
        (c) => !sameId(c, this.handlerOf(task)),
      );
    }
    if (dto.content !== undefined) task.content = dto.content;
    if (dto.basis !== undefined) task.basis = dto.basis;
    await this.applyFieldOutput(task, dto);
    if (dto.type !== undefined) task.type = dto.type;
    if (dto.priority !== undefined) task.priority = dto.priority;
    if (dto.startDate !== undefined) task.startDate = dto.startDate || null;
    if (dto.dueDate !== undefined && dto.dueDate !== task.dueDate) {
      this.moveDueDate(task, dto.dueDate);
    }
    this.assertDates(task.startDate, task.dueDate);
    if (dto.attachmentIds !== undefined) {
      task.attachments = await this.resolveAttachments(
        actor,
        dto.attachmentIds,
        task.attachments,
      );
    }

    const changes = this.diff(before, await this.snapshot(task));
    if (!changes.length) return { message: 'Không có thay đổi.', data: { id } };
    await task.save();
    await this.log(task, actor, 'UPDATED', '', changes);
    return { message: 'Đã cập nhật nhiệm vụ.', data: { id } };
  }

  // =================================================== luồng tự khai

  async createSelfReport(jwt: JwtPayloadUser, dto: SelfReportDto) {
    const actor = await this.loadActor(jwt);
    this.assertCanSelfReport(actor);
    const collaboratorIds = await this.assertSelfReportCollaborators(
      actor,
      dto.collaboratorIds ?? [],
    );
    this.assertDates(dto.startDate, dto.dueDate);
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );

    const task = await this.taskModel.create({
      departmentId: actor.departmentId,
      source: 'SELF_REPORTED',
      content: dto.content ?? '',
      basis: dto.basis ?? '',
      fieldId: await this.fields.assertUsable(dto.fieldId),
      output: dto.output ?? '',
      createdById: actor.id,
      ownerId: actor.id,
      handlerId: actor.id,
      collaboratorIds,
      startDate: dto.startDate ?? null,
      dueDate: dto.dueDate ?? null,
      status: 'DRAFT',
      reportedDone: dto.reportedDone ?? false,
      result: dto.result ?? '',
      attachments,
    });
    await this.log(task, actor, 'CREATED', 'Hình thức: Tự khai');

    if (dto.submit) return this.submitTask(actor, task);
    return { message: 'Đã lưu nháp.', data: { id: String(task._id) } };
  }

  async updateSelfReport(jwt: JwtPayloadUser, id: string, dto: SelfReportDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (
      task.source !== 'SELF_REPORTED' ||
      !this.capabilities(actor, task).edit
    ) {
      throw new ForbiddenException(
        'Chỉ sửa được bản tự khai của mình khi còn nháp hoặc bị trả lại.',
      );
    }
    const before = await this.snapshot(task);
    if (dto.content !== undefined) task.content = dto.content;
    if (dto.basis !== undefined) task.basis = dto.basis;
    await this.applyFieldOutput(task, dto);
    if (dto.collaboratorIds !== undefined) {
      task.collaboratorIds = await this.assertSelfReportCollaborators(
        actor,
        dto.collaboratorIds,
      );
    }
    if (dto.startDate !== undefined) task.startDate = dto.startDate || null;
    if (dto.dueDate !== undefined) task.dueDate = dto.dueDate || null;
    if (dto.reportedDone !== undefined) task.reportedDone = dto.reportedDone;
    if (dto.result !== undefined) task.result = dto.result;
    if (dto.attachmentIds !== undefined) {
      task.attachments = await this.resolveAttachments(
        actor,
        dto.attachmentIds,
        task.attachments,
      );
    }
    this.assertDates(task.startDate, task.dueDate);

    const changes = this.diff(before, await this.snapshot(task));
    if (changes.length) {
      await task.save();
      await this.log(task, actor, 'UPDATED', '', changes);
    }
    if (dto.submit) return this.submitTask(actor, task);
    return {
      message: changes.length ? 'Đã lưu.' : 'Không có thay đổi.',
      data: { id },
    };
  }

  async submit(jwt: JwtPayloadUser, id: string) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).submit) {
      throw new ForbiddenException('Bạn không gửi được bản này.');
    }
    return this.submitTask(actor, task);
  }

  /**
   * Gửi bản tự khai. Người duyệt bước 1 chốt theo bảng Phân công phụ trách
   * TẠI LÚC GỬI (S2): trợ lý có Phó ban phụ trách → Phó ban; còn lại → Trưởng ban.
   */
  private async submitTask(actor: Actor, task: TaskDocument) {
    if (!task.content.trim())
      throw new BadRequestException('Vui lòng nhập nội dung nhiệm vụ.');
    if (task.reportedDone && !task.result.trim()) {
      throw new BadRequestException('Việc đã làm xong cần ghi kết quả.');
    }
    if (!task.reportedDone && !task.dueDate) {
      throw new BadRequestException(
        'Việc đang thực hiện cần có hạn hoàn thành.',
      );
    }

    let deputyId: Types.ObjectId | null = null;
    if (!actor.isDeputy && actor.supervisorId) {
      const deputy = await this.userModel
        .findOne({
          _id: actor.supervisorId,
          isActive: true,
          departmentId: actor.departmentId,
          'roleAssignments.roleCode': RoleCode.DEPUTY,
        })
        .select('_id')
        .lean();
      deputyId = deputy?._id ?? null;
    }

    const from = task.status;
    const code = task.code ?? (await this.nextCode(actor.departmentId));
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: { $in: ['DRAFT', 'RETURNED'] } },
      {
        $set: {
          code,
          status: 'PENDING_REVIEW',
          review: {
            kind: 'SUBMISSION',
            stage: deputyId ? 'DEPUTY' : 'HEAD',
            deputyId,
            since: new Date(),
          },
          proposal: null,
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Bản này vừa được người khác xử lý - tải lại trang.',
      );

    const target = deputyId
      ? `Phó ban ${await this.nameOf(deputyId)}`
      : 'Trưởng ban';
    await this.log(
      updated,
      actor,
      'SUBMITTED',
      noteLines(
        [from === 'RETURNED' ? 'Gửi lại tới' : 'Gửi tới', target],
        ['Tình trạng', updated.reportedDone ? 'Đã làm xong' : 'Đang thực hiện'],
        ['Kết quả', updated.reportedDone ? updated.result : ''],
      ),
    );
    await this.notifyReviewers(
      updated,
      actor,
      `${actor.name} gửi bản tự khai ${code}`,
    );
    return {
      message: `Đã gửi lên ${target}.`,
      data: { id: String(updated._id), code },
    };
  }

  // ======================================================== duyệt

  async approve(jwt: JwtPayloadUser, id: string, dto: ApproveTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    const can = this.capabilities(actor, task);
    if (!can.review || !task.review) {
      throw new ForbiddenException(
        'Bạn không duyệt được bản này ở bước hiện tại.',
      );
    }
    if (task.review.kind === 'COMPLETION') {
      return this.confirmCompletion(actor, task, dto);
    }

    // ---- bước 1: Phó ban duyệt, đề xuất loại / mức độ, chuyển Trưởng ban
    if (task.review.stage === 'DEPUTY') {
      if (!dto.type || !dto.priority) {
        throw new BadRequestException(
          'Vui lòng chọn loại nhiệm vụ và mức độ ưu tiên.',
        );
      }
      if (task.reportedDone && !dto.evaluation) {
        throw new BadRequestException(
          'Việc đã làm xong cần đề xuất mức đánh giá.',
        );
      }
      const updated = await this.taskModel.findOneAndUpdate(
        { _id: task._id, status: 'PENDING_REVIEW', 'review.stage': 'DEPUTY' },
        {
          $set: {
            'review.stage': 'HEAD',
            'review.since': new Date(),
            proposal: {
              type: dto.type,
              priority: dto.priority,
              evaluation: task.reportedDone ? dto.evaluation : null,
              byId: actor.id,
              at: new Date(),
            },
          },
        },
        { new: true },
      );
      if (!updated)
        throw new ConflictException(
          'Bản này vừa được người khác xử lý - tải lại trang.',
        );
      await this.log(
        updated,
        actor,
        'APPROVED_STEP',
        this.proposalNote(dto, task.reportedDone, dto.note),
      );
      await this.notifyReviewers(
        updated,
        actor,
        `${actor.name} đã duyệt bước 1 bản ${updated.code}`,
      );
      return { message: 'Đã duyệt, chuyển Trưởng ban chốt.', data: { id } };
    }

    // ---- bước 2: Trưởng ban chốt
    const type = dto.type ?? task.proposal?.type;
    const priority = dto.priority ?? task.proposal?.priority;
    const evaluation = dto.evaluation ?? task.proposal?.evaluation ?? null;
    if (!type || !priority) {
      throw new BadRequestException(
        'Vui lòng chọn loại nhiệm vụ và mức độ ưu tiên.',
      );
    }
    if (task.reportedDone && !evaluation) {
      throw new BadRequestException('Việc đã làm xong cần chọn mức đánh giá.');
    }
    const now = new Date();
    const done = task.reportedDone;
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'PENDING_REVIEW', 'review.stage': 'HEAD' },
      {
        $set: {
          type,
          priority,
          status: done ? 'COMPLETED' : 'IN_PROGRESS',
          workState: done ? null : task.progress > 0 ? 'ACTIVE' : 'NOT_STARTED',
          review: null,
          lastReturn: null,
          approvedById: actor.id,
          assignedAt: now,
          // Bản tự khai được chốt: hạn lúc này là hạn gốc.
          originalDueDate: task.dueDate ?? null,
          ...(done
            ? {
                progress: 100,
                completedAt: now,
                confirmedById: actor.id,
                evaluation,
              }
            : {}),
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Bản này vừa được người khác xử lý - tải lại trang.',
      );

    const changes: FieldChange[] = [];
    if (task.proposal?.type && task.proposal.type !== type) {
      changes.push({
        field: 'type',
        from: LABELS.type[task.proposal.type],
        to: LABELS.type[type],
      });
    }
    if (task.proposal?.priority && task.proposal.priority !== priority) {
      changes.push({
        field: 'priority',
        from: LABELS.priority[task.proposal.priority],
        to: LABELS.priority[priority],
      });
    }
    if (
      done &&
      task.proposal?.evaluation &&
      evaluation &&
      task.proposal.evaluation !== evaluation
    ) {
      changes.push({
        field: 'evaluation',
        from: LABELS.evaluation[task.proposal.evaluation],
        to: LABELS.evaluation[evaluation],
      });
    }
    await this.log(
      updated,
      actor,
      'APPROVED',
      noteLines(
        ['Kết quả', done ? 'Đã hoàn thành' : 'Chuyển Đang thực hiện'],
        ['Đánh giá', done ? LABELS.evaluation[evaluation!] : ''],
        ['Loại', LABELS.type[type]],
        ['Ưu tiên', LABELS.priority[priority]],
        ['Ý kiến', dto.note],
      ),
      changes,
    );
    await this.notifications.notify(
      [task.createdById, task.proposal?.byId].map((userId) => ({
        userId,
        kind: 'APPROVED' as const,
        title: `Đã chốt ${updated.code}`,
        body: done
          ? `Trưởng ban xác nhận hoàn thành: ${updated.content}`
          : `Trưởng ban đã duyệt: ${updated.content}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return {
      message: done
        ? 'Đã chốt hoàn thành.'
        : 'Đã chốt, nhiệm vụ chuyển Đang thực hiện.',
      data: { id },
    };
  }

  /**
   * Trả lại (S7): Phó ban trả về người lập; Trưởng ban chọn trả về Phó ban
   * (bước trước) hoặc về người lập (ban đầu). Luôn bắt buộc lý do.
   */
  async returnTask(jwt: JwtPayloadUser, id: string, dto: ReturnTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    const can = this.capabilities(actor, task);
    const to = dto.to ?? 'START';
    if (!can.review || !can.returnTargets.includes(to)) {
      throw new ForbiddenException(
        'Bạn không trả lại được bản này theo cách đó.',
      );
    }
    const stage = task.review!.stage;
    const completion = task.review!.kind === 'COMPLETION';
    const event = { byId: actor.id, at: new Date(), reason: dto.reason };

    const update =
      to === 'PREVIOUS'
        ? {
            $set: {
              'review.stage': 'DEPUTY',
              'review.since': new Date(),
              proposal: null,
              lastReturn: event,
            },
          }
        : {
            $set: {
              // Báo cáo hoàn thành bị trả thì quay về Đang thực hiện (C2);
              // bản tự khai bị trả thì về người lập sửa.
              status: completion ? 'IN_PROGRESS' : 'RETURNED',
              ...(completion ? { workState: 'ACTIVE' } : {}),
              review: null,
              proposal: null,
              lastReturn: event,
            },
          };
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: task.status, 'review.stage': stage },
      update,
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Bản này vừa được người khác xử lý - tải lại trang.',
      );

    const where =
      to === 'PREVIOUS'
        ? `về Phó ban ${await this.nameOf(task.review!.deputyId)}`
        : completion
          ? `về người xử lý chính ${await this.nameOf(this.handlerOf(task))}`
          : `về người lập ${await this.nameOf(task.createdById)}`;
    await this.log(
      updated,
      actor,
      'RETURNED',
      noteLines(['Trả về', where.replace(/^về /, '')], ['Lý do', dto.reason]),
    );
    const recipients: Array<Types.ObjectId | null | undefined> =
      to === 'PREVIOUS'
        ? [task.review!.deputyId]
        : completion
          ? [this.handlerOf(task), task.ownerId, task.proposal?.byId]
          : [task.createdById, task.proposal?.byId];
    await this.notifications.notify(
      recipients.map((userId) => ({
        userId,
        kind: 'RETURNED' as const,
        title: `Bị trả lại ${updated.code}`,
        body: `${actor.name} trả lại.\nLý do: ${dto.reason}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: `Đã trả ${where}.`, data: { id } };
  }

  async cancel(jwt: JwtPayloadUser, id: string, dto: CancelTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).cancel) {
      throw new ForbiddenException('Bạn không huỷ được nhiệm vụ này.');
    }
    const from = task.status;
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: from },
      {
        $set: {
          status: 'CANCELLED',
          review: null,
          extensionRequest: null,
          workState: null,
          waiting: null,
          cancellation: { byId: actor.id, at: new Date(), reason: dto.reason },
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(updated, actor, 'CANCELLED', `Lý do: ${dto.reason}`, [
      {
        field: 'status',
        from: LABELS.status[from],
        to: LABELS.status.CANCELLED,
      },
    ]);
    if (from !== 'DRAFT') {
      await this.notifications.notify(
        [
          task.ownerId,
          task.handlerId,
          ...task.collaboratorIds,
          task.assignerId,
          task.review?.deputyId,
        ].map((userId) => ({
          userId,
          kind: 'INFORM' as const,
          title: `Đã huỷ ${updated.code ?? 'nhiệm vụ'}`,
          body: `${actor.name} huỷ nhiệm vụ.\nLý do: ${dto.reason}`,
          href: `/tasks/${id}`,
        })),
        { skipUserId: actor.id },
      );
    }
    return { message: 'Đã huỷ nhiệm vụ.', data: { id } };
  }

  // ============================================ xử lý, tiến độ, hoàn thành

  /**
   * Chủ trì là Phó ban chuyển tiếp cho một trợ lý mình phụ trách làm người xử
   * lý chính. Chuyển lại cho người khác được; chủ trì vẫn xem, cho ý kiến,
   * thu hồi được.
   */
  async forward(jwt: JwtPayloadUser, id: string, dto: ForwardTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).forward) {
      throw new ForbiddenException('Bạn không chuyển tiếp được nhiệm vụ này.');
    }
    if (!actor.supervisedIds.some((s) => sameId(s, dto.handlerId))) {
      throw new BadRequestException(
        'Chỉ chuyển tiếp cho trợ lý mình phụ trách.',
      );
    }
    const previous = this.handlerOf(task);
    if (sameId(previous, dto.handlerId)) {
      throw new BadRequestException('Người này đang là người xử lý chính.');
    }
    const handlerId = new Types.ObjectId(dto.handlerId);

    // Phối hợp thêm: chỉ trợ lý mình phụ trách. Giữ người phối hợp cấp trên đã
    // giao; người xử lý chính thì không đồng thời là phối hợp.
    const added = [...new Set(dto.collaboratorIds ?? [])].filter(
      (c) => c !== dto.handlerId,
    );
    if (added.some((c) => !actor.supervisedIds.some((s) => sameId(s, c)))) {
      throw new BadRequestException(
        'Người phối hợp phải là trợ lý mình phụ trách.',
      );
    }
    const existing = task.collaboratorIds.map(String);
    const fresh = added.filter((c) => !existing.includes(c));
    const collaboratorIds = [...existing, ...fresh]
      .filter((c) => c !== dto.handlerId)
      .map((c) => new Types.ObjectId(c));

    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        ownerId: actor.id,
        updatedAt: task.updatedAt,
        ...this.handlerIs(previous),
      },
      {
        $set: { handlerId, forwardedById: actor.id, collaboratorIds },
        ...(sameId(previous, task.ownerId)
          ? {}
          : { $addToSet: { formerHandlerIds: previous } }),
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );

    const name = await this.nameOf(handlerId);
    const freshNames = await Promise.all(
      fresh.map((c) => this.nameOf(new Types.ObjectId(c))),
    );
    const replaced = !sameId(previous, task.ownerId);
    await this.log(
      updated,
      actor,
      'FORWARDED',
      noteLines(
        ['Người xử lý chính', name],
        ['Thay', replaced ? await this.nameOf(previous) : ''],
        ['Phối hợp thêm', freshNames.join(', ')],
        ['Chỉ đạo', dto.note],
      ),
    );
    await this.notifications.notify(
      [
        {
          userId: handlerId,
          kind: 'INCOMING' as const,
          title: `Nhiệm vụ chuyển tiếp ${updated.code}`,
          body: `${actor.name} chuyển bạn xử lý chính: ${updated.content}${dto.note ? `\n${dto.note}` : ''}`,
          href: `/tasks/${id}`,
        },
        ...fresh.map((c) => ({
          userId: c,
          kind: 'INFORM' as const,
          title: `Phối hợp nhiệm vụ ${updated.code}`,
          body: `${actor.name} giao bạn phối hợp với ${name}: ${updated.content}`,
          href: `/tasks/${id}`,
        })),
        ...(replaced
          ? [
              {
                userId: previous,
                kind: 'INFORM' as const,
                title: `Đổi người xử lý ${updated.code}`,
                body: `${actor.name} chuyển nhiệm vụ cho ${name} xử lý.`,
                href: `/tasks/${id}`,
              },
            ]
          : []),
      ],
      { skipUserId: actor.id },
    );
    return { message: `Đã chuyển tiếp cho ${name}.`, data: { id } };
  }

  /** Chủ trì lấy lại quyền xử lý chính. */
  async recall(jwt: JwtPayloadUser, id: string) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).recall) {
      throw new ForbiddenException('Bạn không thu hồi được nhiệm vụ này.');
    }
    const previous = this.handlerOf(task);
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        ownerId: actor.id,
        ...this.handlerIs(previous),
      },
      {
        $set: { handlerId: actor.id, forwardedById: null },
        $addToSet: { formerHandlerIds: previous },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    const name = await this.nameOf(previous);
    await this.log(
      updated,
      actor,
      'RECALLED',
      noteLines(['Thu hồi từ', name], ['Người xử lý chính', actor.name]),
    );
    await this.notifications.notify(
      {
        userId: previous,
        kind: 'INFORM',
        title: `Thu hồi nhiệm vụ ${updated.code}`,
        body: `${actor.name} đã thu hồi, bạn không còn xử lý chính: ${updated.content}`,
        href: `/tasks/${id}`,
      },
      { skipUserId: actor.id },
    );
    return { message: `Đã thu hồi từ ${name}.`, data: { id } };
  }

  /** Chỉ người xử lý chính cập nhật tiến độ (C1, C4). */
  async updateProgress(jwt: JwtPayloadUser, id: string, dto: ProgressTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).progress) {
      throw new ForbiddenException(
        task.parts?.length
          ? 'Nhiệm vụ có công việc thành phần - cập nhật tiến độ từng phần.'
          : 'Chỉ người xử lý chính cập nhật tiến độ khi nhiệm vụ đang thực hiện.',
      );
    }
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );
    const from = task.progress;
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        'parts.0': { $exists: false },
        ...this.handlerIs(actor.id),
      },
      {
        $set: {
          progress: dto.progress,
          // Đang chờ phối hợp thì giữ; còn lại là đã bắt tay vào làm.
          ...(task.workState === 'WAITING' ? {} : { workState: 'ACTIVE' }),
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      'PROGRESS',
      dto.note,
      from !== dto.progress
        ? [{ field: 'progress', from: `${from}%`, to: `${dto.progress}%` }]
        : [],
      attachments,
    );
    return { message: 'Đã cập nhật tiến độ.', data: { id } };
  }

  // ======================================= công việc thành phần (B3)

  /**
   * Lưu cả danh sách công việc thành phần (thêm / sửa / bỏ). Tổng trọng số
   * phải bằng 100. Phần cũ giữ nguyên tiến độ và xác nhận.
   */
  async saveParts(jwt: JwtPayloadUser, id: string, dto: SaveTaskPartsDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).editParts) {
      throw new ForbiddenException(
        'Bạn không sửa được công việc thành phần của nhiệm vụ này.',
      );
    }
    const total = dto.parts.reduce((sum, p) => sum + p.weight, 0);
    if (dto.parts.length && total !== 100) {
      throw new BadRequestException(
        `Tổng trọng số phải bằng 100% (hiện ${total}%).`,
      );
    }
    for (const p of dto.parts) this.assertDates(null, p.dueDate);
    const existing = new Map(
      (task.parts ?? []).map((p) => [String(p._id), p] as const),
    );
    const parts = dto.parts.map((input) => {
      const old = input.id ? existing.get(input.id) : undefined;
      if (input.id && !old) {
        throw new BadRequestException(
          'Công việc thành phần không còn - tải lại trang.',
        );
      }
      return {
        _id: old?._id ?? new Types.ObjectId(),
        title: input.title,
        weight: input.weight,
        output: input.output ?? '',
        dueDate: input.dueDate ?? null,
        progress: old?.progress ?? 0,
        confirmedById: old?.confirmedById ?? null,
        confirmedAt: old?.confirmedAt ?? null,
      };
    });
    const progress = parts.length ? partsProgress(parts) : task.progress;
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'IN_PROGRESS', updatedAt: task.updatedAt },
      { $set: { parts, progress } },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác cập nhật - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      'PARTS_UPDATED',
      parts.length
        ? parts
            .map(
              (p, i) =>
                `${i + 1}. ${p.title} - ${p.weight}%${p.output ? ` - ${p.output}` : ''}`,
            )
            .join('\n')
        : 'Bỏ toàn bộ công việc thành phần',
      progress !== task.progress
        ? [{ field: 'progress', from: `${task.progress}%`, to: `${progress}%` }]
        : [],
    );
    return { message: 'Đã lưu công việc thành phần.', data: { id } };
  }

  /** Người xử lý chính cập nhật tiến độ một phần - tiến độ chung tự tính lại. */
  async updatePartProgress(
    jwt: JwtPayloadUser,
    id: string,
    partId: string,
    dto: PartProgressDto,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).partProgress) {
      throw new ForbiddenException(
        'Chỉ người xử lý chính cập nhật tiến độ khi nhiệm vụ đang thực hiện.',
      );
    }
    const part = task.parts.find((p) => sameId(p._id, partId));
    if (!part)
      throw new NotFoundException('Không tìm thấy công việc thành phần.');
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );
    const fromPart = part.progress;
    const fromTotal = task.progress;
    const unconfirm = Boolean(part.confirmedById) && dto.progress < 100;
    const parts = task.parts.map((p) =>
      sameId(p._id, partId)
        ? {
            ...p.toObject(),
            progress: dto.progress,
            // Hạ tiến độ phần đã xác nhận thì xác nhận không còn đúng.
            ...(unconfirm ? { confirmedById: null, confirmedAt: null } : {}),
          }
        : p.toObject(),
    );
    const progress = partsProgress(parts);
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        updatedAt: task.updatedAt,
        ...this.handlerIs(actor.id),
      },
      {
        $set: {
          parts,
          progress,
          ...(task.workState === 'WAITING' ? {} : { workState: 'ACTIVE' }),
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác cập nhật - tải lại trang.',
      );
    const changes: FieldChange[] = [];
    if (fromPart !== dto.progress)
      changes.push({
        field: 'partProgress',
        from: `${fromPart}%`,
        to: `${dto.progress}%`,
      });
    if (fromTotal !== progress)
      changes.push({
        field: 'progress',
        from: `${fromTotal}%`,
        to: `${progress}%`,
      });
    await this.log(
      updated,
      actor,
      'PROGRESS',
      noteLines(
        ['Công việc', part.title],
        ['Nội dung', dto.note],
        ['Ghi chú', unconfirm ? 'Bỏ xác nhận vì hạ tiến độ' : ''],
      ),
      changes,
      attachments,
    );
    return { message: 'Đã cập nhật tiến độ.', data: { id } };
  }

  /** Người giao / Trưởng ban xác nhận (hoặc bỏ xác nhận) một phần đã xong. */
  async confirmPart(
    jwt: JwtPayloadUser,
    id: string,
    partId: string,
    confirm: boolean,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).confirmPart) {
      throw new ForbiddenException(
        'Chỉ người giao hoặc Trưởng ban xác nhận công việc thành phần.',
      );
    }
    const part = task.parts.find((p) => sameId(p._id, partId));
    if (!part)
      throw new NotFoundException('Không tìm thấy công việc thành phần.');
    if (confirm && part.progress < 100) {
      throw new BadRequestException(
        'Công việc thành phần chưa đạt 100% - chưa xác nhận được.',
      );
    }
    if (confirm === Boolean(part.confirmedById)) {
      return { message: 'Không có thay đổi.', data: { id } };
    }
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'IN_PROGRESS', 'parts._id': part._id },
      {
        $set: {
          'parts.$.confirmedById': confirm ? actor.id : null,
          'parts.$.confirmedAt': confirm ? new Date() : null,
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác cập nhật - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      confirm ? 'PART_CONFIRMED' : 'PART_UNCONFIRMED',
      noteLines(
        ['Công việc', part.title],
        ['Trọng số', `${part.weight}%`],
        ['Tiến độ đã xác nhận', `${confirmedProgress(updated.parts)}%`],
      ),
    );
    await this.notifications.notify(
      [
        {
          userId: this.handlerOf(task),
          kind: confirm ? 'APPROVED' : 'INFORM',
          title: `${confirm ? 'Xác nhận' : 'Bỏ xác nhận'} phần việc ${task.code}`,
          body: `${actor.name}: ${part.title}`,
          href: `/tasks/${id}`,
        },
      ],
      { skipUserId: actor.id },
    );
    return {
      message: confirm ? 'Đã xác nhận phần việc.' : 'Đã bỏ xác nhận.',
      data: { id },
    };
  }

  // ============================================ chờ phối hợp (B4)

  /**
   * Người xử lý chính báo đang chờ phối hợp (chờ ai, việc gì). Hạn gốc giữ
   * nguyên - chờ phối hợp không tự gia hạn (đề cương DEMO 04).
   */
  async setWaiting(jwt: JwtPayloadUser, id: string, dto: WaitingDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).wait) {
      throw new ForbiddenException(
        'Chỉ người xử lý chính báo chờ phối hợp khi nhiệm vụ đang thực hiện.',
      );
    }
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        workState: { $ne: 'WAITING' },
        ...this.handlerIs(actor.id),
      },
      {
        $set: {
          workState: 'WAITING',
          waiting: { note: dto.note, byId: actor.id, since: new Date() },
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác cập nhật - tải lại trang.',
      );
    await this.log(updated, actor, 'WAITING', `Chờ: ${dto.note}`);
    await this.notifications.notify(
      [task.ownerId, task.assignerId, task.forwardedById].map((userId) => ({
        userId,
        kind: 'INFORM' as const,
        title: `Chờ phối hợp ${task.code}`,
        body: `${actor.name}: ${dto.note}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: 'Đã chuyển sang chờ phối hợp.', data: { id } };
  }

  async resumeWork(jwt: JwtPayloadUser, id: string) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).resume) {
      throw new ForbiddenException('Nhiệm vụ không ở trạng thái chờ phối hợp.');
    }
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        workState: 'WAITING',
        ...this.handlerIs(actor.id),
      },
      { $set: { workState: 'ACTIVE', waiting: null } },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác cập nhật - tải lại trang.',
      );
    const days = task.waiting
      ? Math.floor(
          (Date.now() - new Date(task.waiting.since).getTime()) / 86_400_000,
        )
      : 0;
    await this.log(
      updated,
      actor,
      'RESUMED',
      noteLines(
        ['Đã chờ', task.waiting?.note],
        ['Thời gian chờ', days ? `${days} ngày` : 'dưới 1 ngày'],
      ),
    );
    return { message: 'Đã tiếp tục thực hiện.', data: { id } };
  }

  // ==================================================== gia hạn (C6)

  /**
   * Người xử lý chính hoặc chủ trì đề nghị gia hạn kèm lý do. Mỗi lúc chỉ một
   * đề nghị chờ; Trưởng ban quyết (1 cấp), Phó ban phụ trách xem được.
   */
  async requestExtension(
    jwt: JwtPayloadUser,
    id: string,
    dto: RequestExtensionDto,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).requestExtension) {
      throw new ForbiddenException(
        'Chỉ người xử lý chính / chủ trì đề nghị gia hạn khi nhiệm vụ đang thực hiện và chưa có đề nghị chờ duyệt.',
      );
    }
    if (task.dueDate && dto.dueDate <= task.dueDate) {
      throw new BadRequestException(
        `Hạn mới phải sau hạn hiện tại (${ymdLabel(task.dueDate)}).`,
      );
    }
    this.assertDates(task.startDate, dto.dueDate);
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'IN_PROGRESS', extensionRequest: null },
      {
        $set: {
          extensionRequest: {
            dueDate: dto.dueDate,
            reason: dto.reason,
            byId: actor.id,
            at: new Date(),
          },
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      'EXTENSION_REQUESTED',
      noteLines(
        ['Hạn hiện tại', ymdLabel(task.dueDate) || 'Chưa có'],
        ['Hạn đề nghị', ymdLabel(dto.dueDate)],
        ['Lý do', dto.reason],
      ),
    );
    const heads = await this.headsOf(task.departmentId);
    await this.notifications.notify(
      heads.map((userId) => ({
        userId,
        kind: 'INCOMING' as const,
        title: `Đề nghị gia hạn ${updated.code}`,
        body: `${actor.name} đề nghị gia hạn đến ${ymdLabel(dto.dueDate)}.\nLý do: ${dto.reason}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: 'Đã gửi đề nghị gia hạn tới Trưởng ban.', data: { id } };
  }

  /** Trưởng ban duyệt gia hạn - giữ hạn đề nghị hoặc đặt hạn khác. */
  async approveExtension(
    jwt: JwtPayloadUser,
    id: string,
    dto: ApproveExtensionDto,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    const request = task.extensionRequest;
    if (!this.capabilities(actor, task).decideExtension || !request) {
      throw new ForbiddenException('Bạn không duyệt được đề nghị gia hạn này.');
    }
    const dueDate = dto.dueDate ?? request.dueDate;
    this.assertDates(task.startDate, dueDate);
    const from = task.dueDate;
    this.moveDueDate(task, dueDate);
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        'extensionRequest.at': request.at,
      },
      {
        $set: {
          dueDate: task.dueDate,
          originalDueDate: task.originalDueDate,
          extensionCount: task.extensionCount,
          extensionRequest: null,
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Đề nghị vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      'EXTENSION_APPROVED',
      noteLines(
        [
          'Hạn đề nghị',
          dueDate !== request.dueDate ? ymdLabel(request.dueDate) : '',
        ],
        ['Ý kiến', dto.note],
      ),
      [{ field: 'dueDate', from: ymdLabel(from), to: ymdLabel(dueDate) }],
    );
    await this.notifications.notify(
      [request.byId, task.ownerId, this.handlerOf(task)].map((userId) => ({
        userId,
        kind: 'APPROVED' as const,
        title: `Đồng ý gia hạn ${updated.code}`,
        body: `${actor.name} đồng ý gia hạn đến ${ymdLabel(dueDate)}.`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return {
      message: `Đã gia hạn đến ${ymdLabel(dueDate)}.`,
      data: { id },
    };
  }

  async rejectExtension(
    jwt: JwtPayloadUser,
    id: string,
    dto: RejectExtensionDto,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    const request = task.extensionRequest;
    if (!this.capabilities(actor, task).decideExtension || !request) {
      throw new ForbiddenException('Bạn không xử lý được đề nghị gia hạn này.');
    }
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, 'extensionRequest.at': request.at },
      { $set: { extensionRequest: null } },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Đề nghị vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      'EXTENSION_REJECTED',
      noteLines(
        ['Hạn đề nghị', ymdLabel(request.dueDate)],
        ['Giữ hạn', ymdLabel(task.dueDate)],
        ['Lý do', dto.reason],
      ),
    );
    await this.notifications.notify(
      [request.byId, task.ownerId, this.handlerOf(task)].map((userId) => ({
        userId,
        kind: 'RETURNED' as const,
        title: `Không đồng ý gia hạn ${updated.code}`,
        body: `${actor.name}: ${dto.reason}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: 'Đã từ chối đề nghị gia hạn.', data: { id } };
  }

  /**
   * Đổi hạn hiện hành: giữ hạn gốc (lần đầu đổi trên dữ liệu cũ thì chụp hạn
   * cũ làm hạn gốc), lùi hạn thì đếm một lần gia hạn.
   */
  private moveDueDate(task: TaskDocument, dueDate: string) {
    if (!task.originalDueDate && task.dueDate)
      task.originalDueDate = task.dueDate;
    if (task.dueDate && dueDate > task.dueDate) {
      task.extensionCount = (task.extensionCount ?? 0) + 1;
    }
    task.dueDate = dueDate;
  }

  private async headsOf(departmentId: Types.ObjectId) {
    const heads = await this.userModel
      .find({
        departmentId,
        isActive: true,
        'roleAssignments.roleCode': RoleCode.HEAD,
      })
      .select('_id')
      .lean();
    return heads.map((h) => h._id);
  }

  /**
   * Người xử lý chính báo cáo hoàn thành → Chờ xác nhận (C2, S8). Xác nhận 2
   * cấp: Phó ban (người chuyển tiếp, hoặc Phó ban phụ trách trợ lý xử lý) rồi
   * Trưởng ban chốt; không có Phó ban phù hợp thì Trưởng ban chốt luôn.
   */
  async reportDone(jwt: JwtPayloadUser, id: string, dto: ReportDoneDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).report) {
      throw new ForbiddenException(
        'Chỉ người xử lý chính báo cáo hoàn thành khi nhiệm vụ đang thực hiện.',
      );
    }
    const resultAttachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      task.resultAttachments ?? [],
    );
    const deputyId = await this.completionDeputy(task, actor.id);
    const now = new Date();
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'IN_PROGRESS', ...this.handlerIs(actor.id) },
      {
        $set: {
          status: 'PENDING_CONFIRMATION',
          progress: 100,
          result: dto.result,
          resultAttachments,
          reportedAt: now,
          review: {
            kind: 'COMPLETION',
            stage: deputyId ? 'DEPUTY' : 'HEAD',
            deputyId,
            since: now,
          },
          proposal: null,
          // Đã báo xong thì đề nghị gia hạn đang chờ không còn ý nghĩa.
          extensionRequest: null,
          workState: null,
          waiting: null,
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    const target = deputyId
      ? `Phó ban ${await this.nameOf(deputyId)}`
      : 'Trưởng ban';
    await this.log(
      updated,
      actor,
      'REPORTED',
      noteLines(['Gửi xác nhận', target], ['Kết quả', dto.result]),
      task.progress !== 100
        ? [{ field: 'progress', from: `${task.progress}%`, to: '100%' }]
        : [],
      resultAttachments.filter(
        (a) => !(task.resultAttachments ?? []).some((o) => sameId(o.id, a.id)),
      ),
    );
    await this.notifyReviewers(
      updated,
      actor,
      `${actor.name} báo cáo hoàn thành ${updated.code}`,
    );
    return { message: `Đã báo cáo hoàn thành, gửi ${target}.`, data: { id } };
  }

  /** Xác nhận hoàn thành: Phó ban đề xuất mức đánh giá, Trưởng ban chốt. */
  private async confirmCompletion(
    actor: Actor,
    task: TaskDocument,
    dto: ApproveTaskDto,
  ) {
    const id = String(task._id);
    if (task.review!.stage === 'DEPUTY') {
      if (!dto.evaluation) {
        throw new BadRequestException('Vui lòng đề xuất mức đánh giá.');
      }
      const updated = await this.taskModel.findOneAndUpdate(
        {
          _id: task._id,
          status: 'PENDING_CONFIRMATION',
          'review.stage': 'DEPUTY',
        },
        {
          $set: {
            'review.stage': 'HEAD',
            'review.since': new Date(),
            proposal: {
              type: null,
              priority: null,
              evaluation: dto.evaluation,
              byId: actor.id,
              at: new Date(),
            },
          },
        },
        { new: true },
      );
      if (!updated)
        throw new ConflictException(
          'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
        );
      await this.log(
        updated,
        actor,
        'APPROVED_STEP',
        noteLines(
          ['Chuyển tới', 'Trưởng ban chốt'],
          ['Đề xuất đánh giá', LABELS.evaluation[dto.evaluation]],
          ['Ý kiến', dto.note],
        ),
      );
      await this.notifyReviewers(
        updated,
        actor,
        `${actor.name} đã xác nhận bước 1 ${updated.code}`,
      );
      return { message: 'Đã xác nhận, chuyển Trưởng ban chốt.', data: { id } };
    }

    const evaluation = dto.evaluation ?? task.proposal?.evaluation ?? null;
    if (!evaluation) {
      throw new BadRequestException('Vui lòng chọn mức đánh giá.');
    }
    const now = new Date();
    const updated = await this.taskModel.findOneAndUpdate(
      { _id: task._id, status: 'PENDING_CONFIRMATION', 'review.stage': 'HEAD' },
      {
        $set: {
          status: 'COMPLETED',
          review: null,
          lastReturn: null,
          progress: 100,
          completedAt: now,
          confirmedById: actor.id,
          evaluation,
        },
      },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    const proposed = task.proposal?.evaluation;
    await this.log(
      updated,
      actor,
      'APPROVED',
      noteLines(
        ['Kết quả', 'Xác nhận hoàn thành'],
        ['Đánh giá', LABELS.evaluation[evaluation]],
        ['Ý kiến', dto.note],
      ),
      proposed && proposed !== evaluation
        ? [
            {
              field: 'evaluation',
              from: LABELS.evaluation[proposed],
              to: LABELS.evaluation[evaluation],
            },
          ]
        : [],
    );
    await this.notifications.notify(
      [
        this.handlerOf(task),
        task.ownerId,
        task.assignerId,
        task.proposal?.byId,
      ].map((userId) => ({
        userId,
        kind: 'APPROVED' as const,
        title: `Đã xác nhận hoàn thành ${updated.code}`,
        body: `${LABELS.evaluation[evaluation]}: ${updated.content}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: 'Đã xác nhận hoàn thành.', data: { id } };
  }

  /**
   * Ý kiến trên dòng thời gian - mọi người xem được nhiệm vụ đều cho ý kiến
   * (người phối hợp chỉ có quyền này, không cập nhật tiến độ).
   */
  async comment(jwt: JwtPayloadUser, id: string, dto: CommentTaskDto) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    if (!this.capabilities(actor, task).comment) {
      throw new ForbiddenException('Không cho ý kiến được ở trạng thái này.');
    }
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );
    await this.log(task, actor, 'COMMENT', dto.note, [], attachments);
    // Đụng updatedAt để nhiệm vụ nổi lên đầu danh sách.
    await this.taskModel.updateOne(
      { _id: task._id },
      { $currentDate: { updatedAt: true } },
    );
    const body =
      dto.note.length > 200 ? `${dto.note.slice(0, 200)}…` : dto.note;
    await this.notifications.notify(
      [
        this.handlerOf(task),
        task.ownerId,
        task.assignerId,
        task.forwardedById,
        task.createdById,
        ...task.collaboratorIds,
      ].map((userId) => ({
        userId,
        kind: 'COMMENT' as const,
        title: `Ý kiến mới ${task.code ?? ''}`.trim(),
        body: `${actor.name}: ${body}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return { message: 'Đã gửi ý kiến.', data: { id } };
  }

  /**
   * Người phối hợp đánh dấu xong / bỏ đánh dấu phần việc của mình. Chỉ là dấu
   * riêng: nhiệm vụ vẫn Đang thực hiện cho tới khi người xử lý chính báo cáo.
   */
  async markPart(
    jwt: JwtPayloadUser,
    id: string,
    done: boolean,
    dto: PartDoneDto | null,
  ) {
    const actor = await this.loadActor(jwt);
    const task = await this.requireVisible(actor, id);
    const can = this.capabilities(actor, task);
    if (done ? !can.partDone : !can.partUndo) {
      throw new ForbiddenException(
        done
          ? 'Chỉ người phối hợp đánh dấu xong phần việc khi nhiệm vụ đang thực hiện.'
          : 'Bạn chưa đánh dấu xong phần việc nào để bỏ.',
      );
    }
    const attachments = dto
      ? await this.resolveAttachments(actor, dto.attachmentIds ?? [], [])
      : [];
    const note = dto?.note ?? '';
    const updated = await this.taskModel.findOneAndUpdate(
      {
        _id: task._id,
        status: 'IN_PROGRESS',
        collaboratorIds: actor.id,
        'collaboratorDone.userId': done ? { $ne: actor.id } : actor.id,
      },
      done
        ? {
            $push: {
              collaboratorDone: { userId: actor.id, at: new Date(), note },
            },
          }
        : { $pull: { collaboratorDone: { userId: actor.id } } },
      { new: true },
    );
    if (!updated)
      throw new ConflictException(
        'Nhiệm vụ vừa được người khác xử lý - tải lại trang.',
      );
    await this.log(
      updated,
      actor,
      done ? 'PART_DONE' : 'PART_UNDONE',
      noteLines(['Kết quả phần việc', note]),
      [],
      attachments,
    );
    await this.notifications.notify(
      [this.handlerOf(task), task.ownerId].map((userId) => ({
        userId,
        kind: 'INFORM' as const,
        title: done
          ? `Phối hợp đã xong phần việc ${task.code}`
          : `Phối hợp bỏ đánh dấu xong ${task.code}`,
        body: `${actor.name}${note ? `: ${note}` : ''}`,
        href: `/tasks/${id}`,
      })),
      { skipUserId: actor.id },
    );
    return {
      message: done
        ? 'Đã đánh dấu xong phần việc của bạn.'
        : 'Đã bỏ đánh dấu xong.',
      data: { id },
    };
  }

  /** Người xử lý chính hiện tại; dữ liệu cũ chưa có handlerId thì là chủ trì. */
  private handlerOf(task: TaskDocument): Types.ObjectId {
    return task.handlerId ?? task.ownerId;
  }

  /** Điều kiện "người xử lý chính là X" cho các lệnh cập nhật có điều kiện. */
  private handlerIs(userId: Types.ObjectId) {
    return {
      $or: [{ handlerId: userId }, { handlerId: null, ownerId: userId }],
    };
  }

  /** Phó ban xác nhận bước 1 cho báo cáo hoàn thành (S8). null = Trưởng ban chốt luôn. */
  private async completionDeputy(
    task: TaskDocument,
    handlerId: Types.ObjectId,
  ): Promise<Types.ObjectId | null> {
    let candidate: Types.ObjectId | null = null;
    if (task.forwardedById && !sameId(task.forwardedById, handlerId)) {
      candidate = task.forwardedById;
    } else {
      const handler = await this.userModel
        .findById(handlerId)
        .select('supervisorId roleAssignments')
        .lean();
      if (
        handler &&
        !hasRole(handler.roleAssignments, RoleCode.DEPUTY) &&
        handler.supervisorId
      ) {
        candidate = handler.supervisorId;
      }
    }
    if (!candidate || sameId(candidate, handlerId)) return null;
    const deputy = await this.userModel
      .findOne({
        _id: candidate,
        isActive: true,
        departmentId: task.departmentId,
        'roleAssignments.roleCode': RoleCode.DEPUTY,
      })
      .select('_id')
      .lean();
    return deputy?._id ?? null;
  }

  // ======================================================= quyền

  /** Những việc người này được làm với nhiệm vụ - server kiểm và trả về cho client. */
  private capabilities(actor: Actor, task: TaskDocument) {
    const mineCreated = sameId(task.createdById, actor.id);
    const open = !CLOSED.includes(task.status);
    const self = task.source === 'SELF_REPORTED';

    const editable = self
      ? mineCreated && (task.status === 'DRAFT' || task.status === 'RETURNED')
      : task.status === 'IN_PROGRESS' &&
        (sameId(task.assignerId, actor.id) || actor.isHead);

    const handler = this.handlerOf(task);
    const isHandler = sameId(handler, actor.id);
    const inReview =
      (task.status === 'PENDING_REVIEW' ||
        task.status === 'PENDING_CONFIRMATION') &&
      task.review;

    let review = false;
    let returnTargets: Array<'PREVIOUS' | 'START'> = [];
    if (inReview && task.review) {
      if (task.review.stage === 'DEPUTY') {
        review = actor.isDeputy && sameId(task.review.deputyId, actor.id);
        returnTargets = review ? ['START'] : [];
      } else {
        // Không ai tự duyệt bản mình lập, không ai tự xác nhận việc mình xử
        // lý (C3).
        review =
          actor.isHead &&
          (task.review.kind === 'COMPLETION' ? !isHandler : !mineCreated);
        returnTargets = review
          ? task.review.deputyId
            ? ['PREVIOUS', 'START']
            : ['START']
          : [];
      }
    }

    // C8: người giao huỷ việc mình giao; Trưởng ban huỷ mọi việc; người lập rút
    // lại bản tự khai khi chưa ai duyệt.
    const untouched =
      task.status === 'DRAFT' ||
      task.status === 'RETURNED' ||
      (task.status === 'PENDING_REVIEW' && !task.proposal);
    const cancel =
      open &&
      (actor.isHead ||
        (!self && sameId(task.assignerId, actor.id)) ||
        (self && mineCreated && untouched));

    const running = task.status === 'IN_PROGRESS';
    const hasParts = (task.parts?.length ?? 0) > 0;
    const owner = sameId(task.ownerId, actor.id);
    const collaborator = task.collaboratorIds.some((c) => sameId(c, actor.id));
    const partDone = (task.collaboratorDone ?? []).some((d) =>
      sameId(d.userId, actor.id),
    );
    return {
      edit: editable,
      // Chỉ người xử lý chính ở luồng hiện tại cập nhật tiến độ / báo xong.
      // Có công việc thành phần thì tiến độ chung tự tính, không nhập tay.
      progress: running && isHandler && !hasParts,
      report: running && isHandler,
      // Chủ trì là Phó ban chuyển tiếp cho trợ lý mình phụ trách.
      // Đang chuyển cho trợ lý thì phải thu hồi trước rồi mới chuyển người khác.
      forward:
        running &&
        owner &&
        actor.isDeputy &&
        actor.supervisedIds.length > 0 &&
        sameId(handler, task.ownerId),
      recall: running && owner && !sameId(handler, task.ownerId),
      comment: task.status !== 'DRAFT' && task.status !== 'CANCELLED',
      // Người phối hợp đánh dấu xong phần việc của mình (không đóng nhiệm vụ).
      partDone: running && collaborator && !partDone,
      partUndo: running && collaborator && partDone,
      submit:
        self &&
        mineCreated &&
        (task.status === 'DRAFT' || task.status === 'RETURNED'),
      review,
      returnTargets,
      cancel,
      // B3: người xử lý chính, chủ trì, người giao, Trưởng ban sửa danh sách
      // phần việc; người xử lý chính cập nhật tiến độ từng phần; người giao /
      // Trưởng ban xác nhận (không tự xác nhận phần mình làm).
      editParts:
        running &&
        (isHandler ||
          owner ||
          sameId(task.assignerId, actor.id) ||
          actor.isHead),
      partProgress: running && isHandler && hasParts,
      confirmPart:
        running &&
        hasParts &&
        !isHandler &&
        (sameId(task.assignerId, actor.id) || actor.isHead),
      // B4: chờ phối hợp / tiếp tục - người xử lý chính.
      wait: running && isHandler && task.workState !== 'WAITING',
      resume: running && isHandler && task.workState === 'WAITING',
      // C6: người xử lý chính / chủ trì đề nghị; Trưởng ban quyết, không tự
      // duyệt đề nghị của mình.
      requestExtension:
        running && (isHandler || owner) && !task.extensionRequest,
      decideExtension:
        running &&
        actor.isHead &&
        Boolean(task.extensionRequest) &&
        !sameId(task.extensionRequest?.byId, actor.id),
    };
  }

  /** Dùng chung cho phân hệ Kế hoạch. */
  async loadActor(jwt: JwtPayloadUser): Promise<Actor> {
    const user = await this.userModel
      .findById(jwt.uid)
      .select(
        'username fullName rank departmentId roleAssignments supervisorId isActive',
      )
      .lean();
    if (!user?.isActive)
      throw new ForbiddenException('Tài khoản không hợp lệ.');
    const isHead = hasRole(user.roleAssignments, RoleCode.HEAD);
    const isDeputy = hasRole(user.roleAssignments, RoleCode.DEPUTY);
    const isAssistant = hasRole(user.roleAssignments, RoleCode.ASSISTANT);
    if (!isHead && !isDeputy && !isAssistant) {
      throw new ForbiddenException(
        'Tài khoản không tham gia nghiệp vụ nhiệm vụ.',
      );
    }
    if (!user.departmentId) {
      throw new ForbiddenException(
        'Tài khoản chưa thuộc Ban nào - liên hệ quản trị hệ thống.',
      );
    }
    const supervisedIds = isDeputy
      ? (
          await this.userModel
            .find({
              supervisorId: user._id,
              departmentId: user.departmentId,
              isActive: true,
              'roleAssignments.roleCode': RoleCode.ASSISTANT,
            })
            .select('_id')
            .lean()
        ).map((u) => u._id)
      : [];
    return {
      id: user._id,
      uid: String(user._id),
      name: personName(user),
      departmentId: user.departmentId,
      isHead,
      isDeputy,
      isAssistant,
      supervisedIds,
      supervisorId: user.supervisorId ?? null,
    };
  }

  /**
   * Phạm vi xem (§13): Trưởng ban - cả Ban; Phó ban - việc của mình và của
   * trợ lý mình phụ trách, việc mình giao, bản đang chờ mình duyệt; trợ lý -
   * việc mình chủ trì / phối hợp / lập. Nháp chỉ người lập thấy.
   */
  visibility(actor: Actor): Record<string, unknown> {
    const notOthersDraft = {
      $or: [{ status: { $ne: 'DRAFT' } }, { createdById: actor.id }],
    };
    if (actor.isHead)
      return { departmentId: actor.departmentId, ...notOthersDraft };
    const people = actor.isDeputy
      ? [actor.id, ...actor.supervisedIds]
      : [actor.id];
    const reach: Record<string, unknown>[] = [
      { ownerId: { $in: people } },
      { handlerId: { $in: people } },
      { formerHandlerIds: { $in: people } },
      { collaboratorIds: { $in: people } },
      { createdById: actor.id },
    ];
    if (actor.isDeputy) {
      reach.push(
        { assignerId: actor.id },
        { 'review.deputyId': actor.id },
        { 'proposal.byId': actor.id },
      );
    }
    return {
      $and: [
        { departmentId: actor.departmentId },
        notOthersDraft,
        { $or: reach },
      ],
    };
  }

  private viewFilter(
    actor: Actor,
    view: 'mine' | 'assigned' | 'review' | 'all',
  ): Record<string, unknown> {
    switch (view) {
      case 'assigned':
        return { assignerId: actor.id };
      case 'review': {
        const or: Record<string, unknown>[] = [];
        if (actor.isDeputy)
          or.push({ 'review.stage': 'DEPUTY', 'review.deputyId': actor.id });
        if (actor.isHead)
          or.push(
            {
              'review.kind': 'SUBMISSION',
              'review.stage': 'HEAD',
              createdById: { $ne: actor.id },
            },
            { 'review.kind': 'COMPLETION', 'review.stage': 'HEAD' },
          );
        if (!or.length) return { _id: null };
        return {
          status: { $in: ['PENDING_REVIEW', 'PENDING_CONFIRMATION'] },
          $or: or,
        };
      }
      case 'all':
        return actor.isHead || actor.isDeputy ? {} : { _id: null };
      default:
        return {
          $or: [
            { ownerId: actor.id },
            { handlerId: actor.id },
            { collaboratorIds: actor.id },
            { createdById: actor.id },
          ],
        };
    }
  }

  private async requireVisible(actor: Actor, id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Không tìm thấy nhiệm vụ.');
    const task = await this.taskModel.findOne({
      $and: [{ _id: new Types.ObjectId(id) }, this.visibility(actor)],
    });
    if (!task) throw new NotFoundException('Không tìm thấy nhiệm vụ.');
    return task;
  }

  private assertCanSelfReport(actor: Actor) {
    if (!actor.isAssistant && !actor.isDeputy) {
      throw new ForbiddenException('Chỉ trợ lý, Phó ban lập bản tự khai.');
    }
  }

  /** Chủ trì / phối hợp hợp lệ theo vai trò người giao (G2–G4, C3). */
  private async assertAssignees(
    actor: Actor,
    ownerId: string,
    collaboratorIds: string[],
  ) {
    let allowed: Set<string>;
    if (actor.isHead) {
      const members = await this.departmentMembers(actor.departmentId);
      allowed = new Set(
        members
          .filter(
            (m) =>
              hasRole(m.roleAssignments, RoleCode.DEPUTY) ||
              hasRole(m.roleAssignments, RoleCode.ASSISTANT),
          )
          .map((m) => String(m._id)),
      );
    } else {
      allowed = new Set(actor.supervisedIds.map(String));
    }
    if (!allowed.has(ownerId)) {
      throw new BadRequestException(
        actor.isHead
          ? 'Người chủ trì phải là Phó ban hoặc trợ lý đang hoạt động trong Ban.'
          : 'Phó ban chỉ giao cho trợ lý mình phụ trách.',
      );
    }
    const collaborators = [...new Set(collaboratorIds)].filter(
      (id) => id !== ownerId,
    );
    const outside = collaborators.filter((id) => !allowed.has(id));
    if (outside.length) {
      throw new BadRequestException(
        actor.isHead
          ? 'Người phối hợp phải là Phó ban hoặc trợ lý đang hoạt động trong Ban.'
          : 'Phó ban chỉ chọn người phối hợp trong số trợ lý mình phụ trách.',
      );
    }
    return {
      ownerId: new Types.ObjectId(ownerId),
      collaboratorIds: collaborators.map((id) => new Types.ObjectId(id)),
    };
  }

  private async assertSelfReportCollaborators(actor: Actor, ids: string[]) {
    const unique = [...new Set(ids)].filter((id) => id !== actor.uid);
    if (!unique.length) return [];
    const members = await this.departmentMembers(actor.departmentId);
    const allowed = new Set(
      members
        .filter(
          (m) =>
            hasRole(m.roleAssignments, RoleCode.DEPUTY) ||
            hasRole(m.roleAssignments, RoleCode.ASSISTANT),
        )
        .map((m) => String(m._id)),
    );
    if (unique.some((id) => !allowed.has(id))) {
      throw new BadRequestException(
        'Người phối hợp phải là Phó ban hoặc trợ lý đang hoạt động trong Ban.',
      );
    }
    return unique.map((id) => new Types.ObjectId(id));
  }

  /** Lĩnh vực / sản phẩm (B1). Lĩnh vực đang gắn mà đã ngừng dùng thì giữ. */
  private async applyFieldOutput(
    task: TaskDocument,
    dto: { fieldId?: string | null; output?: string },
  ) {
    if (dto.output !== undefined) task.output = dto.output;
    if (dto.fieldId !== undefined && !sameId(dto.fieldId, task.fieldId)) {
      task.fieldId = await this.fields.assertUsable(dto.fieldId);
    }
  }

  private assertDates(start?: string | null, due?: string | null) {
    if (start && due && start > due) {
      throw new BadRequestException(
        'Ngày bắt đầu không được sau hạn hoàn thành.',
      );
    }
  }

  // ============================================================ tiện ích

  private departmentMembers(departmentId: Types.ObjectId) {
    return this.userModel
      .find({ departmentId, isActive: true })
      .select('username fullName rank position roleAssignments')
      .lean<Person[]>();
  }

  private async nameOf(id?: Types.ObjectId | null) {
    if (!id) return '';
    return personName(
      await this.userModel.findById(id).select(PERSON_FIELDS).lean(),
    );
  }

  /** Mã `<mã Ban>-<năm>-<số thứ tự>`, đếm lại mỗi năm (K1). */
  private async nextCode(departmentId: Types.ObjectId) {
    const dept = await this.departmentModel
      .findById(departmentId)
      .select('code')
      .lean();
    const year = businessYear();
    const key = `${dept?.code ?? 'NV'}-${year}`;
    const counter = await this.taskModel.db
      .collection<{ _id: string; seq: number }>('task_counters')
      .findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
    const seq = counter?.seq ?? 1;
    return `${key}-${String(seq).padStart(3, '0')}`;
  }

  /**
   * Tệp đính kèm: giữ tệp đã có; tệp mới phải do chính người này tải lên. Tên,
   * kích thước, độ mật đọc từ GridFS - không tin client.
   */
  private async resolveAttachments(
    actor: Actor,
    ids: string[],
    existing: TaskAttachment[],
  ) {
    const wanted = [...new Set(ids)];
    const kept = new Map(existing.map((a) => [String(a.id), a]));
    const fresh = wanted.filter((id) => !kept.has(id));
    const files = fresh.length
      ? await this.taskModel.db
          .collection('uploads.files')
          .find({ _id: { $in: fresh.map((id) => new Types.ObjectId(id)) } })
          .project<{
            _id: Types.ObjectId;
            filename: string;
            length: number;
            metadata?: {
              uploadedById?: Types.ObjectId;
              classification?: unknown;
            };
          }>({ filename: 1, length: 1, metadata: 1 })
          .toArray()
      : [];
    const byId = new Map(files.map((f) => [String(f._id), f]));
    return wanted.map((id) => {
      const old = kept.get(id);
      if (old) return old;
      const file = byId.get(id);
      if (!file || !sameId(file.metadata?.uploadedById, actor.id)) {
        throw new BadRequestException(
          'Tệp đính kèm không tồn tại hoặc không phải do bạn tải lên.',
        );
      }
      return {
        id: file._id,
        name: file.filename,
        size: file.length,
        mimeType: mimeTypeFor(file.filename),
        classification: parseClassification(file.metadata?.classification),
      };
    });
  }

  /** Giá trị hiển thị của các trường - để so trước / sau khi sửa. */
  private async snapshot(task: TaskDocument): Promise<Record<string, string>> {
    const ids = [task.ownerId, ...task.collaboratorIds];
    const people = await this.userModel
      .find({ _id: { $in: ids } })
      .select(PERSON_FIELDS)
      .lean();
    const name = new Map(people.map((p) => [String(p._id), personName(p)]));
    return {
      content: task.content,
      basis: task.basis,
      field: await this.fields.nameOf(task.fieldId),
      output: task.output ?? '',
      type: task.type ? LABELS.type[task.type] : '',
      priority: task.priority ? LABELS.priority[task.priority] : '',
      owner: name.get(String(task.ownerId)) ?? '',
      collaborators: task.collaboratorIds
        .map((id) => name.get(String(id)) ?? '')
        .join(', '),
      startDate: ymdLabel(task.startDate),
      dueDate: ymdLabel(task.dueDate),
      reportedDone:
        task.source === 'SELF_REPORTED'
          ? task.reportedDone
            ? 'Đã làm xong'
            : 'Đang thực hiện'
          : '',
      result: task.result,
      attachments: task.attachments.map((a) => a.name).join(', '),
    };
  }

  private diff(
    before: Record<string, string>,
    after: Record<string, string>,
  ): FieldChange[] {
    return Object.keys(after)
      .filter((field) => before[field] !== after[field])
      .map((field) => ({ field, from: before[field] ?? '', to: after[field] }));
  }

  private async log(
    task: TaskDocument,
    actor: Actor,
    action: HistoryAction,
    note = '',
    changes: FieldChange[] = [],
    attachments: TaskAttachment[] = [],
  ) {
    await this.historyModel.create({
      taskId: task._id,
      actorId: actor.id,
      actorName: actor.name,
      action,
      note,
      changes,
      attachments,
      at: new Date(),
    });
  }

  private proposalNote(dto: ApproveTaskDto, done: boolean, note?: string) {
    return noteLines(
      ['Chuyển tới', 'Trưởng ban chốt'],
      ['Đề xuất loại', LABELS.type[dto.type!]],
      ['Đề xuất ưu tiên', LABELS.priority[dto.priority!]],
      [
        'Đề xuất đánh giá',
        done && dto.evaluation ? LABELS.evaluation[dto.evaluation] : '',
      ],
      ['Ý kiến', note],
    );
  }

  /** Báo cho người đang phải duyệt bước hiện tại. */
  private async notifyReviewers(
    task: TaskDocument,
    actor: Actor,
    title: string,
  ) {
    let reviewers: Array<Types.ObjectId | null | undefined> = [];
    if (task.review?.stage === 'DEPUTY') {
      reviewers = [task.review.deputyId];
    } else {
      // Bản tự khai: Trưởng ban không tự duyệt bản mình lập. Báo cáo hoàn
      // thành: báo mọi Trưởng ban (Trưởng ban không xử lý chính).
      const exclude =
        task.review?.kind === 'COMPLETION' ? null : task.createdById;
      const heads = await this.userModel
        .find({
          departmentId: task.departmentId,
          isActive: true,
          'roleAssignments.roleCode': RoleCode.HEAD,
        })
        .select('_id')
        .lean();
      reviewers = heads.map((h) => h._id).filter((id) => !sameId(id, exclude));
    }
    await this.notifications.notify(
      reviewers.map((userId) => ({
        userId,
        kind: 'INCOMING' as const,
        title,
        body: task.content,
        href: `/tasks/${String(task._id)}`,
      })),
      { skipUserId: actor.id },
    );
  }
}
