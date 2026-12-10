import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import type { JwtPayloadUser } from '@/common/interfaces/jwt-payload-user.interface';
import { FieldsService } from '@/modules/fields/fields.service';
import { Task, TaskDocument } from '@/modules/tasks/schemas/task.schema';
import type { TaskAttachment } from '@/modules/tasks/schemas/task.schema';
import { BUSINESS_TIMEZONE } from '@/modules/tasks/task.constants';
import {
  TasksService,
  personName,
  type Actor,
} from '@/modules/tasks/tasks.service';
import {
  mimeTypeFor,
  parseClassification,
} from '@/modules/uploads/upload-file.utils';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';
import {
  DOSSIER_KINDS,
  KIND_DEFS,
  cleanAttrs,
  type DossierKind,
} from './dossier-kinds';
import {
  CloseDossierDto,
  CreateDossierDto,
  DossierListQueryDto,
  DossierTaskDto,
  SaveChecksDto,
  SaveMilestonesDto,
  UpdateDossierDto,
} from './dto/dossier.dto';
import {
  Dossier,
  DossierDocument,
  type DossierCheck,
  type DossierMilestone,
} from './schemas/dossier.schema';

type LeanDossier = Omit<Dossier, 'milestones' | 'checks'> & {
  _id: Types.ObjectId;
  milestones: Array<DossierMilestone & { _id: Types.ObjectId }>;
  checks: Array<DossierCheck & { _id: Types.ObjectId }>;
};

/** Một hạn của hồ sơ - dùng cho danh sách, Tổng quan và nhắc hạn. */
export type DossierDeadline = {
  /** Khoá ổn định của hạn (đổi hạn → khoá mới, được nhắc lại). */
  key: string;
  dossierId: Types.ObjectId;
  departmentId: Types.ObjectId;
  code: string;
  title: string;
  /** "Mốc: Kiểm tra lần 1", "Hạn đăng kiểm", "Khắc phục: ..." */
  what: string;
  dueDate: string;
  recipients: Types.ObjectId[];
};

const PERSON_FIELDS = 'username fullName rank position';
const TASK_FIELDS = 'code content status progress dueDate handlerId ownerId';

function businessToday(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function sameId(
  a?: Types.ObjectId | string | null,
  b?: Types.ObjectId | string | null,
) {
  return Boolean(a && b && String(a) === String(b));
}

function dmy(ymd?: string | null) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

/** Các hạn còn mở của một hồ sơ (mốc chưa xong, hạn thuộc tính, khắc phục). */
function openDeadlines(d: LeanDossier): DossierDeadline[] {
  if (d.status !== 'OPEN') return [];
  const recipients = [d.ownerId, d.createdById].filter(
    (x): x is Types.ObjectId => Boolean(x),
  );
  const base = {
    dossierId: d._id,
    departmentId: d.departmentId,
    code: d.code,
    title: d.title,
    recipients,
  };
  const out: DossierDeadline[] = [];
  for (const m of d.milestones) {
    if (m.doneAt || !m.dueDate) continue;
    out.push({
      ...base,
      key: `m:${String(m._id)}:${m.dueDate}`,
      what: `Mốc: ${m.title}`,
      dueDate: m.dueDate,
    });
  }
  for (const def of KIND_DEFS[d.kind].attrs) {
    const value = d.attrs?.[def.key];
    if (!def.due || !value) continue;
    out.push({
      ...base,
      key: `a:${def.key}:${value}`,
      what: def.label,
      dueDate: value,
    });
  }
  for (const c of d.checks) {
    if (c.result !== 'FAIL' || c.fixedDate || !c.remedyDueDate) continue;
    out.push({
      ...base,
      key: `c:${String(c._id)}:${c.remedyDueDate}`,
      what: `Khắc phục: ${c.title}`,
      dueDate: c.remedyDueDate,
    });
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

function stats(d: LeanDossier, today: string) {
  const deadlines = openDeadlines(d);
  const msDone = d.milestones.filter((m) => m.doneAt).length;
  const fails = d.checks.filter((c) => c.result === 'FAIL');
  return {
    milestoneTotal: d.milestones.length,
    milestoneDone: msDone,
    progress: d.milestones.length
      ? Math.round((msDone / d.milestones.length) * 100)
      : d.status === 'CLOSED'
        ? 100
        : null,
    checkTotal: d.checks.length,
    checkPass: d.checks.filter((c) => c.result === 'PASS').length,
    checkFail: fails.length,
    checkFailOpen: fails.filter((c) => !c.fixedDate).length,
    overdue: deadlines.filter((x) => x.dueDate < today).length,
    next: deadlines.find((x) => x.dueDate >= today) ?? deadlines[0] ?? null,
  };
}

@Injectable()
export class DossiersService {
  constructor(
    @InjectModel(Dossier.name)
    private readonly model: Model<DossierDocument>,
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly tasks: TasksService,
    private readonly fields: FieldsService,
  ) {}

  /** Danh mục phân hệ + thuộc tính riêng - giao diện dựng form từ đây. */
  kinds() {
    return {
      message: 'OK',
      data: DOSSIER_KINDS.map((k) => KIND_DEFS[k]),
    };
  }

  /** Số hồ sơ đang mở / có hạn quá theo từng phân hệ - nhãn trên tab. */
  async summary(jwt: JwtPayloadUser) {
    const actor = await this.tasks.loadActor(jwt);
    const today = businessToday();
    const rows = await this.model
      .find({ departmentId: actor.departmentId, status: 'OPEN' })
      .select(
        'kind status attrs milestones checks ownerId createdById code title departmentId',
      )
      .lean<LeanDossier[]>();
    return {
      message: 'OK',
      data: DOSSIER_KINDS.map((kind) => {
        const list = rows.filter((r) => r.kind === kind);
        return {
          kind,
          open: list.length,
          overdue: list.filter((r) => stats(r, today).overdue > 0).length,
        };
      }),
    };
  }

  async list(jwt: JwtPayloadUser, query: DossierListQueryDto) {
    const actor = await this.tasks.loadActor(jwt);
    const today = businessToday();
    const filter: Record<string, unknown> = {
      departmentId: actor.departmentId,
    };
    if (query.kind) filter.kind = query.kind;
    if (query.status) filter.status = query.status;
    if (query.q) {
      const rx = new RegExp(
        query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );
      filter.$or = [{ code: rx }, { title: rx }, { description: rx }];
    }
    const rows = await this.model
      .find(filter)
      .select('-log')
      .sort({ status: -1, updatedAt: -1 })
      .limit(500)
      .lean<LeanDossier[]>();
    const people = await this.people(rows.map((r) => r.ownerId));
    return {
      message: 'OK',
      data: rows.map((r) => ({
        _id: String(r._id),
        kind: r.kind,
        code: r.code,
        title: r.title,
        status: r.status,
        fieldId: r.fieldId ? String(r.fieldId) : null,
        owner: r.ownerId ? (people.get(String(r.ownerId)) ?? null) : null,
        startDate: r.startDate,
        endDate: r.endDate,
        attrs: r.attrs ?? {},
        taskCount: r.taskIds.length,
        ...this.publicStats(stats(r, today)),
      })),
      // Để trong `meta`: TransformInterceptor chỉ giữ message / data / meta.
      meta: { canCreate: this.canManage(actor) },
    };
  }

  async detail(jwt: JwtPayloadUser, id: string) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.require(actor, id);
    const d = doc.toObject() as unknown as LeanDossier;
    const today = businessToday();
    const linked = d.taskIds.length
      ? await this.taskModel
          .find({ _id: { $in: d.taskIds } })
          .select(TASK_FIELDS)
          .lean()
      : [];
    const people = await this.people([
      d.ownerId,
      d.createdById,
      ...d.milestones.map((m) => m.doneById),
      ...linked.map((t) => t.handlerId ?? t.ownerId),
    ]);
    const person = (pid?: Types.ObjectId | null) =>
      pid ? (people.get(String(pid)) ?? null) : null;
    const editable = this.canEdit(actor, doc);
    return {
      message: 'OK',
      data: {
        _id: String(d._id),
        kind: d.kind,
        code: d.code,
        title: d.title,
        description: d.description,
        basis: d.basis,
        status: d.status,
        conclusion: d.conclusion,
        fieldId: d.fieldId ? String(d.fieldId) : null,
        owner: person(d.ownerId),
        createdBy: person(d.createdById),
        startDate: d.startDate,
        endDate: d.endDate,
        closedAt: d.closedAt,
        attrs: d.attrs ?? {},
        milestones: d.milestones.map((m) => ({
          _id: String(m._id),
          title: m.title,
          dueDate: m.dueDate,
          note: m.note,
          doneAt: m.doneAt,
          doneBy: person(m.doneById),
        })),
        checks: d.checks.map((c) => ({
          _id: String(c._id),
          title: c.title,
          result: c.result,
          note: c.note,
          remedy: c.remedy,
          remedyDueDate: c.remedyDueDate,
          fixedDate: c.fixedDate,
        })),
        attachments: d.attachments.map((a) => ({ ...a, id: String(a.id) })),
        tasks: d.taskIds
          .map((tid) => linked.find((t) => sameId(t._id, tid)))
          .filter(Boolean)
          .map((t) => ({
            _id: String(t!._id),
            code: t!.code ?? '',
            content: t!.content,
            status: t!.status,
            progress: t!.status === 'COMPLETED' ? 100 : (t!.progress ?? 0),
            dueDate: t!.dueDate ?? null,
            handler: person(t!.handlerId ?? t!.ownerId),
          })),
        deadlines: openDeadlines(d).map((x) => ({
          what: x.what,
          dueDate: x.dueDate,
          overdue: x.dueDate < today,
        })),
        log: [...d.log].reverse(),
        ...this.publicStats(stats(d, today)),
        can: {
          edit: editable && d.status === 'OPEN',
          close: this.canManage(actor) && d.status === 'OPEN',
          reopen: this.canManage(actor) && d.status === 'CLOSED',
        },
      },
    };
  }

  /** Hồ sơ có gắn nhiệm vụ này (hiện ở trang nhiệm vụ). */
  async byTask(jwt: JwtPayloadUser, taskId: string) {
    const actor = await this.tasks.loadActor(jwt);
    if (!Types.ObjectId.isValid(taskId)) return { message: 'OK', data: [] };
    const rows = await this.model
      .find({
        departmentId: actor.departmentId,
        taskIds: new Types.ObjectId(taskId),
      })
      .select('kind code title status')
      .lean();
    return {
      message: 'OK',
      data: rows.map((r) => ({
        _id: String(r._id),
        kind: r.kind,
        kindLabel: KIND_DEFS[r.kind].label,
        code: r.code,
        title: r.title,
        status: r.status,
      })),
    };
  }

  // ============================================================ ghi

  async create(jwt: JwtPayloadUser, dto: CreateDossierDto) {
    const actor = await this.tasks.loadActor(jwt);
    if (!this.canManage(actor)) {
      throw new ForbiddenException('Chỉ Trưởng ban, Phó ban lập hồ sơ.');
    }
    const def = KIND_DEFS[dto.kind];
    const { attrs, error } = cleanAttrs(dto.kind, dto.attrs);
    if (error) throw new BadRequestException(error);
    this.assertRange(dto.startDate, dto.endDate);
    const ownerId = await this.assertMember(actor, dto.ownerId);
    const fieldId =
      dto.fieldId !== undefined
        ? await this.fields.assertUsable(dto.fieldId)
        : await this.fields.idByCode(def.fieldCode);
    const attachments = await this.resolveAttachments(
      actor,
      dto.attachmentIds ?? [],
      [],
    );
    const code = await this.nextCode(actor, dto.kind);
    const doc = await this.model.create({
      departmentId: actor.departmentId,
      kind: dto.kind,
      code,
      title: dto.title,
      description: dto.description ?? '',
      basis: dto.basis ?? '',
      fieldId,
      ownerId,
      startDate: dto.startDate ?? null,
      endDate: dto.endDate ?? null,
      attrs,
      attachments,
      createdById: actor.id,
      log: [this.entry(actor, 'CREATED', `${def.label}: ${dto.title}`)],
    });
    return { message: 'Đã lập hồ sơ.', data: { id: String(doc._id), code } };
  }

  async update(jwt: JwtPayloadUser, id: string, dto: UpdateDossierDto) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.requireEditable(actor, id);
    const notes: string[] = [];
    // Chỉ dùng cho trường chuỗi / ObjectId / null.
    const set = (
      key: keyof Dossier,
      value: string | Types.ObjectId | null,
      label: string,
    ) => {
      const before = doc.get(key as string) as string | Types.ObjectId | null;
      if (String(before ?? '') === String(value ?? '')) return;
      doc.set(key, value);
      notes.push(label);
    };
    if (dto.title !== undefined) set('title', dto.title, 'tên');
    if (dto.description !== undefined)
      set('description', dto.description, 'mô tả');
    if (dto.basis !== undefined) set('basis', dto.basis, 'căn cứ');
    if (dto.startDate !== undefined || dto.endDate !== undefined) {
      const start = dto.startDate !== undefined ? dto.startDate : doc.startDate;
      const end = dto.endDate !== undefined ? dto.endDate : doc.endDate;
      this.assertRange(start, end);
      set('startDate', start ?? null, 'ngày bắt đầu');
      set('endDate', end ?? null, 'ngày kết thúc');
    }
    if (dto.ownerId !== undefined) {
      // Đổi người phụ trách là việc của người quản lý, không phải của chính
      // người phụ trách.
      if (!this.canManage(actor) && !sameId(dto.ownerId, doc.ownerId)) {
        throw new ForbiddenException(
          'Chỉ Trưởng ban, Phó ban đổi người phụ trách.',
        );
      }
      set('ownerId', await this.assertMember(actor, dto.ownerId), 'phụ trách');
    }
    if (dto.fieldId !== undefined && !sameId(dto.fieldId, doc.fieldId)) {
      set('fieldId', await this.fields.assertUsable(dto.fieldId), 'lĩnh vực');
    }
    if (dto.attrs !== undefined) {
      const { attrs, error } = cleanAttrs(doc.kind, dto.attrs);
      if (error) throw new BadRequestException(error);
      const before = JSON.stringify(doc.attrs ?? {});
      if (before !== JSON.stringify(attrs)) {
        doc.set('attrs', attrs);
        doc.markModified('attrs');
        notes.push('thông tin riêng');
      }
    }
    if (dto.attachmentIds !== undefined) {
      const next = await this.resolveAttachments(
        actor,
        dto.attachmentIds,
        doc.attachments,
      );
      const before = doc.attachments.map((a) => String(a.id)).join(',');
      if (before !== next.map((a) => String(a.id)).join(',')) {
        doc.set('attachments', next);
        notes.push('tệp minh chứng');
      }
    }
    if (!notes.length)
      return { message: 'Không có gì thay đổi.', data: { id } };
    doc.log.push(this.entry(actor, 'UPDATED', `Sửa ${notes.join(', ')}`));
    await doc.save();
    return { message: 'Đã lưu hồ sơ.', data: { id } };
  }

  /** Lưu cả danh sách mốc (thêm / sửa / xoá / đánh dấu xong). */
  async saveMilestones(
    jwt: JwtPayloadUser,
    id: string,
    dto: SaveMilestonesDto,
  ) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.requireEditable(actor, id);
    const old = new Map(doc.milestones.map((m) => [String(m._id), m]));
    let doneCount = 0;
    const next = dto.milestones.map((m) => {
      const prev = m._id ? old.get(m._id) : undefined;
      const done = m.done ?? Boolean(prev?.doneAt);
      if (done && !prev?.doneAt) doneCount++;
      return {
        _id: prev?._id ?? new Types.ObjectId(),
        title: m.title,
        dueDate: m.dueDate ?? null,
        note: m.note ?? '',
        doneAt: done ? (prev?.doneAt ?? new Date()) : null,
        doneById: done ? (prev?.doneById ?? actor.id) : null,
      };
    });
    doc.set('milestones', next);
    doc.log.push(
      this.entry(
        actor,
        'MILESTONES',
        `${next.length} mốc` + (doneCount ? `, ${doneCount} mốc vừa xong` : ''),
      ),
    );
    await doc.save();
    return { message: 'Đã lưu các mốc.', data: { id } };
  }

  /** Lưu cả danh sách mục kiểm tra / tồn tại - khắc phục. */
  async saveChecks(jwt: JwtPayloadUser, id: string, dto: SaveChecksDto) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.requireEditable(actor, id);
    const old = new Map(doc.checks.map((c) => [String(c._id), c]));
    for (const c of dto.checks) {
      if (c.result === 'FAIL' && !c.remedy?.trim() && !c.fixedDate) {
        throw new BadRequestException(
          `"${c.title}": không đạt thì phải ghi biện pháp khắc phục.`,
        );
      }
    }
    const next = dto.checks.map((c) => {
      const failed = c.result === 'FAIL';
      return {
        _id: (c._id && old.get(c._id)?._id) || new Types.ObjectId(),
        title: c.title,
        result: c.result ?? 'PENDING',
        note: c.note ?? '',
        remedy: failed ? (c.remedy ?? '') : '',
        remedyDueDate: failed ? (c.remedyDueDate ?? null) : null,
        fixedDate: failed ? (c.fixedDate ?? null) : null,
      };
    });
    doc.set('checks', next);
    const fail = next.filter((c) => c.result === 'FAIL');
    doc.log.push(
      this.entry(
        actor,
        'CHECKS',
        `${next.length} mục; đạt ${next.filter((c) => c.result === 'PASS').length}, không đạt ${fail.length} (đã khắc phục ${fail.filter((c) => c.fixedDate).length})`,
      ),
    );
    await doc.save();
    return { message: 'Đã lưu kết quả kiểm tra.', data: { id } };
  }

  async close(jwt: JwtPayloadUser, id: string, dto: CloseDossierDto) {
    const actor = await this.tasks.loadActor(jwt);
    if (!this.canManage(actor)) {
      throw new ForbiddenException('Chỉ Trưởng ban, Phó ban đóng hồ sơ.');
    }
    const doc = await this.require(actor, id);
    if (doc.status === 'CLOSED') {
      return { message: 'Hồ sơ đã đóng.', data: { id } };
    }
    doc.status = 'CLOSED';
    doc.closedAt = new Date();
    doc.conclusion = dto.conclusion ?? doc.conclusion;
    doc.log.push(this.entry(actor, 'CLOSED', dto.conclusion ?? ''));
    await doc.save();
    return { message: 'Đã đóng hồ sơ.', data: { id } };
  }

  async reopen(jwt: JwtPayloadUser, id: string) {
    const actor = await this.tasks.loadActor(jwt);
    if (!this.canManage(actor)) {
      throw new ForbiddenException('Chỉ Trưởng ban, Phó ban mở lại hồ sơ.');
    }
    const doc = await this.require(actor, id);
    if (doc.status === 'OPEN')
      return { message: 'Hồ sơ đang mở.', data: { id } };
    doc.status = 'OPEN';
    doc.closedAt = null;
    doc.log.push(this.entry(actor, 'REOPENED'));
    await doc.save();
    return { message: 'Đã mở lại hồ sơ.', data: { id } };
  }

  async linkTask(jwt: JwtPayloadUser, id: string, dto: DossierTaskDto) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.requireEditable(actor, id);
    const task = await this.taskModel
      .findOne({
        $and: [
          { _id: new Types.ObjectId(dto.taskId) },
          this.tasks.visibility(actor),
          { status: { $nin: ['DRAFT', 'CANCELLED'] } },
        ],
      })
      .select('code content')
      .lean();
    if (!task) {
      throw new NotFoundException(
        'Không tìm thấy nhiệm vụ (hoặc nhiệm vụ còn nháp / đã huỷ).',
      );
    }
    if (doc.taskIds.some((t) => sameId(t, task._id))) {
      return { message: 'Nhiệm vụ đã gắn với hồ sơ.', data: { id } };
    }
    await this.model.updateOne(
      { _id: doc._id },
      {
        $addToSet: { taskIds: task._id },
        $push: {
          log: this.entry(
            actor,
            'TASK_LINKED',
            `${task.code ?? ''} ${task.content}`.trim(),
          ),
        },
      },
    );
    return { message: 'Đã gắn nhiệm vụ vào hồ sơ.', data: { id } };
  }

  async unlinkTask(jwt: JwtPayloadUser, id: string, taskId: string) {
    const actor = await this.tasks.loadActor(jwt);
    const doc = await this.requireEditable(actor, id);
    const linked = doc.taskIds.find((t) => sameId(t, taskId));
    if (!linked) throw new NotFoundException('Nhiệm vụ không gắn ở đây.');
    const task = await this.taskModel
      .findById(linked)
      .select('code content')
      .lean();
    await this.model.updateOne(
      { _id: doc._id },
      {
        $pull: { taskIds: linked },
        $push: {
          log: this.entry(
            actor,
            'TASK_UNLINKED',
            `${task?.code ?? ''} ${task?.content ?? ''}`.trim(),
          ),
        },
      },
    );
    return { message: 'Đã bỏ gắn nhiệm vụ.', data: { id } };
  }

  // ============================================================ nhắc hạn

  /** Mọi hạn còn mở đến `until` (gồm cả hạn đã quá) - cho nhắc hạn, Tổng quan. */
  async deadlines(
    until: string,
    departmentId?: Types.ObjectId,
  ): Promise<DossierDeadline[]> {
    const rows = await this.model
      .find({ status: 'OPEN', ...(departmentId ? { departmentId } : {}) })
      .select('-log -attachments -description')
      .lean<LeanDossier[]>();
    return rows
      .flatMap(openDeadlines)
      .filter((x) => x.dueDate <= until)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  hrefOf(id: Types.ObjectId) {
    return `/dossiers/${String(id)}`;
  }

  labelOf(x: DossierDeadline) {
    return `${x.code} ${x.title} - ${x.what}, hạn ${dmy(x.dueDate)}`;
  }

  // ============================================================ tiện ích

  private publicStats(s: ReturnType<typeof stats>) {
    return {
      ...s,
      next: s.next ? { what: s.next.what, dueDate: s.next.dueDate } : null,
    };
  }

  private canManage(actor: Actor) {
    return actor.isHead || actor.isDeputy;
  }

  private canEdit(actor: Actor, doc: Pick<Dossier, 'ownerId'>) {
    return this.canManage(actor) || sameId(doc.ownerId, actor.id);
  }

  private async require(actor: Actor, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy hồ sơ.');
    }
    const doc = await this.model.findOne({
      _id: new Types.ObjectId(id),
      departmentId: actor.departmentId,
    });
    if (!doc) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return doc;
  }

  private async requireEditable(actor: Actor, id: string) {
    const doc = await this.require(actor, id);
    if (!this.canEdit(actor, doc)) {
      throw new ForbiddenException(
        'Chỉ người phụ trách hồ sơ, Trưởng ban, Phó ban được cập nhật.',
      );
    }
    if (doc.status !== 'OPEN') {
      throw new BadRequestException('Hồ sơ đã đóng - mở lại để cập nhật.');
    }
    return doc;
  }

  private assertRange(start?: string | null, end?: string | null) {
    if (start && end && end < start) {
      throw new BadRequestException(
        'Ngày kết thúc không được trước ngày bắt đầu.',
      );
    }
  }

  private async assertMember(actor: Actor, userId?: string | null) {
    if (!userId) return null;
    const ok = await this.userModel.exists({
      _id: new Types.ObjectId(userId),
      departmentId: actor.departmentId,
      isActive: true,
    });
    if (!ok) {
      throw new BadRequestException(
        'Người phụ trách phải là người đang hoạt động trong Ban.',
      );
    }
    return new Types.ObjectId(userId);
  }

  /** HS-HL-2026-001 - đánh số lại mỗi năm, mỗi phân hệ. */
  private async nextCode(actor: Actor, kind: DossierKind) {
    const year = businessToday().slice(0, 4);
    const prefix = `HS-${KIND_DEFS[kind].short}-${year}`;
    const counter = await this.model.db
      .collection<{ _id: string; seq: number }>('counters')
      .findOneAndUpdate(
        { _id: `dossier:${String(actor.departmentId)}:${prefix}` },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
    return `${prefix}-${String(counter?.seq ?? 1).padStart(3, '0')}`;
  }

  /** Như nhiệm vụ: tệp mới phải do chính người này tải lên; thông tin đọc từ GridFS. */
  private async resolveAttachments(
    actor: Actor,
    ids: string[],
    existing: TaskAttachment[],
  ): Promise<TaskAttachment[]> {
    const wanted = [...new Set(ids)];
    const kept = new Map(existing.map((a) => [String(a.id), a]));
    const fresh = wanted.filter((fid) => !kept.has(fid));
    const files = fresh.length
      ? await this.model.db
          .collection('uploads.files')
          .find({ _id: { $in: fresh.map((fid) => new Types.ObjectId(fid)) } })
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
    return wanted.map((fid) => {
      const old = kept.get(fid);
      if (old) return old;
      const file = byId.get(fid);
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

  private async people(ids: Array<Types.ObjectId | null | undefined>) {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    const rows = unique.length
      ? await this.userModel
          .find({ _id: { $in: unique.map((i) => new Types.ObjectId(i)) } })
          .select(PERSON_FIELDS)
          .lean()
      : [];
    return new Map(
      rows.map((r) => [
        String(r._id),
        {
          _id: String(r._id),
          name: personName(r),
          position: r.position?.trim() ?? '',
        },
      ]),
    );
  }

  private entry(actor: Actor, action: string, note = '') {
    return {
      at: new Date(),
      actorId: actor.id,
      actorName: actor.name,
      action,
      note,
    };
  }
}
