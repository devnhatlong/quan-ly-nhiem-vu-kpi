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
import { User, UserDocument } from '@/modules/users/schemas/user.schema';
import { FieldsService } from '@/modules/fields/fields.service';
import { Task, TaskDocument } from '@/modules/tasks/schemas/task.schema';
import { BUSINESS_TIMEZONE } from '@/modules/tasks/task.constants';
import {
  TasksService,
  personName,
  type Actor,
} from '@/modules/tasks/tasks.service';
import {
  CreatePlanDto,
  ImportPlanItemsDto,
  LinkTaskDto,
  PlanItemDto,
  PlanListQueryDto,
  UpdatePlanDto,
} from './dto/plan.dto';
import {
  PLAN_LEVELS,
  isValidPeriod,
  nextPeriod,
  parentPeriod,
  periodAt,
  periodCode,
  periodLabel,
  periodRange,
  previousPeriod,
  type PlanLevel,
  type PlanPeriod,
} from './plan-period';
import {
  Plan,
  PlanDocument,
  type PlanItem,
  type PlanItemOrigin,
} from './schemas/plan.schema';

type LeanItem = PlanItem & { _id: Types.ObjectId };
type LeanPlan = Omit<Plan, 'items'> & {
  _id: Types.ObjectId;
  items: LeanItem[];
};
type LeanTask = {
  _id: Types.ObjectId;
  code?: string;
  fieldId?: Types.ObjectId | null;
  content: string;
  status: string;
  progress: number;
  dueDate?: string | null;
  originalDueDate?: string | null;
  ownerId?: Types.ObjectId | null;
  handlerId?: Types.ObjectId | null;
};

export type ItemState = 'DONE' | 'OVERDUE' | 'IN_PROGRESS' | 'NO_TASK';

const TASK_FIELDS =
  'code content status progress dueDate originalDueDate ownerId handlerId fieldId';
const PERSON_FIELDS = 'username fullName rank position';
const LEVEL_ORDER: Record<PlanLevel, number> = {
  YEAR: 0,
  QUARTER: 1,
  MONTH: 2,
  WEEK: 3,
};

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

function periodOf(plan: Pick<Plan, 'level' | 'year' | 'period'>): PlanPeriod {
  return { level: plan.level, year: plan.year, period: plan.period };
}

/**
 * Chỉ số tiến độ của một họ kế hoạch (C4). Tiến độ một nội dung:
 * 1. Có nhiệm vụ gắn vào: trung bình tiến độ các nhiệm vụ (hoàn thành = 100,
 *    bỏ nhiệm vụ đã huỷ).
 * 2. Không có nhiệm vụ, có nội dung kế thừa ở kỳ dưới: trung bình theo trọng
 *    số của các nội dung con.
 * 3. Không có cả hai, đã chuyển sang kỳ sau: lấy tiến độ bản chuyển tiếp.
 * 4. Còn lại: 0.
 */
class ProgressIndex {
  private readonly children = new Map<string, LeanItem[]>();
  private readonly carried = new Map<string, LeanItem>();
  private readonly memo = new Map<string, number>();
  private readonly visiting = new Set<string>();

  constructor(
    plans: LeanPlan[],
    readonly tasks: Map<string, LeanTask>,
  ) {
    for (const plan of plans) {
      for (const item of plan.items) {
        if (!item.sourceItemId) continue;
        const key = String(item.sourceItemId);
        if (item.origin === 'CARRIED') {
          this.carried.set(key, item);
        } else if (item.origin === 'INHERITED') {
          const list = this.children.get(key) ?? [];
          list.push(item);
          this.children.set(key, list);
        }
      }
    }
  }

  liveTasks(item: LeanItem) {
    return item.taskIds
      .map((id) => this.tasks.get(String(id)))
      .filter((t): t is LeanTask => Boolean(t) && t!.status !== 'CANCELLED');
  }

  childCount(item: LeanItem) {
    return this.children.get(String(item._id))?.length ?? 0;
  }

  carriedTo(item: LeanItem) {
    return this.carried.get(String(item._id)) ?? null;
  }

  progress(item: LeanItem): number {
    const key = String(item._id);
    const cached = this.memo.get(key);
    if (cached !== undefined) return cached;
    if (this.visiting.has(key)) return 0;
    this.visiting.add(key);

    let value = 0;
    const tasks = this.liveTasks(item);
    const kids = this.children.get(key) ?? [];
    const next = this.carried.get(key);
    if (tasks.length) {
      value =
        tasks.reduce(
          (s, t) => s + (t.status === 'COMPLETED' ? 100 : t.progress || 0),
          0,
        ) / tasks.length;
    } else if (kids.length) {
      value = weighted(kids.map((k) => [k.weight, this.progress(k)]));
    } else if (next) {
      value = this.progress(next);
    }
    value = Math.round(value);
    this.visiting.delete(key);
    this.memo.set(key, value);
    return value;
  }

  state(item: LeanItem, today: string): ItemState {
    const p = this.progress(item);
    if (p >= 100) return 'DONE';
    if (item.dueDate && item.dueDate < today) return 'OVERDUE';
    if (
      !this.liveTasks(item).length &&
      !this.childCount(item) &&
      !this.carriedTo(item)
    )
      return 'NO_TASK';
    return 'IN_PROGRESS';
  }

  planProgress(plan: LeanPlan) {
    return weighted(plan.items.map((i) => [i.weight, this.progress(i)]));
  }
}

function weighted(pairs: Array<[number, number]>) {
  const total = pairs.reduce((s, [w]) => s + (w || 1), 0);
  if (!total) return 0;
  return Math.round(pairs.reduce((s, [w, p]) => s + (w || 1) * p, 0) / total);
}

/**
 * Kế hoạch năm → quý → tháng → tuần (C1–C4). Cả Ban xem được; Trưởng ban,
 * Phó ban lập / sửa; Trưởng ban ban hành.
 */
@Injectable()
export class PlansService {
  constructor(
    @InjectModel(Plan.name) private readonly planModel: Model<PlanDocument>,
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly tasks: TasksService,
    private readonly fields: FieldsService,
  ) {}

  // ================================================================ đọc

  async list(jwt: JwtPayloadUser, query: PlanListQueryDto) {
    const actor = await this.tasks.loadActor(jwt);
    const today = businessToday();
    const year = query.year ?? Number(today.slice(0, 4));
    const filter: Record<string, unknown> = {
      departmentId: actor.departmentId,
      year,
    };
    if (query.level) filter.level = query.level;
    const plans = await this.planModel.find(filter).lean<LeanPlan[]>();
    plans.sort(
      (a, b) =>
        LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.period - b.period,
    );
    const index = await this.index(plans);
    return {
      message: 'OK',
      data: {
        year,
        current: Object.fromEntries(
          PLAN_LEVELS.map((level) => [level, periodAt(level, today)]),
        ),
        plans: plans.map((plan) => this.summary(plan, index, today)),
      },
    };
  }

  async detail(jwt: JwtPayloadUser, id: string) {
    const actor = await this.tasks.loadActor(jwt);
    const plan = await this.requirePlan(actor, id);
    const lean = plan.toObject() as unknown as LeanPlan;
    const index = await this.index([lean]);
    const today = businessToday();
    const period = periodOf(plan);

    const up = parentPeriod(period);
    const [parent, previous, next, children] = await Promise.all([
      up ? this.findPeriod(actor, up) : null,
      this.findPeriod(actor, previousPeriod(period)),
      this.findPeriod(actor, nextPeriod(period)),
      this.childPlans(actor, plan),
    ]);
    const childIndex = await this.index(children);

    const ownerIds = lean.items.map((i) => i.ownerId).filter(Boolean);
    const taskOwnerIds = [...index.tasks.values()].map(
      (t) => t.handlerId ?? t.ownerId,
    );
    const people = await this.people([
      ...ownerIds,
      ...taskOwnerIds,
      plan.createdById,
      plan.issuedById,
    ]);

    const sourcePlanIds = [
      ...new Set(
        lean.items
          .map((i) => i.sourcePlanId)
          .filter(Boolean)
          .map(String),
      ),
    ];
    const sources = await this.planModel
      .find({ _id: { $in: sourcePlanIds } })
      .select('code title')
      .lean();
    const sourceById = new Map(sources.map((s) => [String(s._id), s]));

    const brief = (p: LeanPlan | null) =>
      p ? { id: String(p._id), code: p.code, title: p.title } : null;

    return {
      message: 'OK',
      data: {
        plan: {
          ...this.summary(lean, index, today),
          basis: lean.basis,
          createdBy: people.get(String(plan.createdById)) ?? null,
          issuedBy: plan.issuedById
            ? (people.get(String(plan.issuedById)) ?? null)
            : null,
          issuedAt: plan.issuedAt,
          log: [...lean.log].reverse(),
        },
        items: lean.items.map((item) => {
          const source = item.sourcePlanId
            ? sourceById.get(String(item.sourcePlanId))
            : null;
          return {
            _id: String(item._id),
            code: item.code,
            rootCode: item.rootCode,
            title: item.title,
            output: item.output,
            basis: item.basis,
            note: item.note,
            owner: item.ownerId
              ? (people.get(String(item.ownerId)) ?? null)
              : null,
            fieldId: item.fieldId ? String(item.fieldId) : null,
            dueDate: item.dueDate,
            originalDueDate: item.originalDueDate,
            weight: item.weight,
            origin: item.origin,
            source: source
              ? { id: String(source._id), code: source.code }
              : null,
            tasks: item.taskIds
              .map((tid) => index.tasks.get(String(tid)))
              .filter((t): t is LeanTask => Boolean(t))
              .map((t) => ({
                _id: String(t._id),
                code: t.code ?? null,
                content: t.content,
                status: t.status,
                progress: t.status === 'COMPLETED' ? 100 : t.progress,
                dueDate: t.dueDate ?? null,
                handler: people.get(String(t.handlerId ?? t.ownerId)) ?? null,
              })),
            childCount: index.childCount(item),
            carriedTo: index.carriedTo(item)?.code ?? null,
            progress: index.progress(item),
            state: index.state(item, today),
          };
        }),
        parent: brief(parent),
        previous: brief(previous),
        next: brief(next),
        children: children.map((c) => this.summary(c, childIndex, today)),
        can: {
          manage: this.canManage(actor),
          issue: actor.isHead && plan.status === 'DRAFT',
        },
      },
    };
  }

  /** Kế hoạch các kỳ đang diễn ra (năm, quý, tháng, tuần) - màn hình điều hành. */
  async currentPlans(actor: Actor) {
    const today = businessToday();
    const periods = PLAN_LEVELS.map((level) => periodAt(level, today));
    const plans = await this.planModel
      .find({
        departmentId: actor.departmentId,
        $or: periods.map((p) => ({
          level: p.level,
          year: p.year,
          period: p.period,
        })),
      })
      .lean<LeanPlan[]>();
    const index = await this.index(plans);
    return periods.map((p) => {
      const plan = plans.find(
        (x) =>
          x.level === p.level && x.year === p.year && x.period === p.period,
      );
      return {
        level: p.level,
        periodLabel: periodLabel(p),
        plan: plan ? this.summary(plan, index, today) : null,
      };
    });
  }

  /** Kế hoạch có nội dung gắn nhiệm vụ này (hiện ở trang nhiệm vụ). */
  async byTask(jwt: JwtPayloadUser, taskId: string) {
    const actor = await this.tasks.loadActor(jwt);
    if (!Types.ObjectId.isValid(taskId)) return { message: 'OK', data: [] };
    const tid = new Types.ObjectId(taskId);
    const plans = await this.planModel
      .find({ departmentId: actor.departmentId, 'items.taskIds': tid })
      .select(
        'code title level year period items.code items.title items.taskIds',
      )
      .lean<LeanPlan[]>();
    plans.sort(
      (a, b) =>
        LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
        a.year - b.year ||
        a.period - b.period,
    );
    return {
      message: 'OK',
      data: plans.flatMap((p) =>
        p.items
          .filter((i) => i.taskIds.some((x) => sameId(x, tid)))
          .map((i) => ({
            planId: String(p._id),
            planCode: p.code,
            planTitle: p.title,
            level: p.level,
            itemCode: i.code,
            itemTitle: i.title,
          })),
      ),
    };
  }

  /** Người chọn làm chủ trì nội dung: Phó ban, trợ lý trong Ban. */
  async owners(jwt: JwtPayloadUser) {
    const actor = await this.tasks.loadActor(jwt);
    const members = await this.userModel
      .find({
        departmentId: actor.departmentId,
        isActive: true,
        'roleAssignments.roleCode': {
          $in: [RoleCode.DEPUTY, RoleCode.ASSISTANT],
        },
      })
      .select(`${PERSON_FIELDS} roleAssignments`)
      .lean();
    return {
      message: 'OK',
      data: members
        .map((m) => {
          const deputy = (m.roleAssignments ?? []).some(
            (r) => r?.roleCode === (RoleCode.DEPUTY as string),
          );
          return {
            id: String(m._id),
            name: personName(m),
            role: deputy ? 'DEPUTY' : 'ASSISTANT',
            position: m.position?.trim() ?? '',
          };
        })
        .sort((a, b) =>
          a.role === b.role
            ? a.name.localeCompare(b.name, 'vi')
            : a.role === 'DEPUTY'
              ? -1
              : 1,
        ),
    };
  }

  // ============================================================ kế hoạch

  async create(jwt: JwtPayloadUser, dto: CreatePlanDto) {
    const actor = await this.manager(jwt);
    const period: PlanPeriod = {
      level: dto.level,
      year: dto.year,
      period: dto.level === 'YEAR' ? 0 : dto.period,
    };
    if (!isValidPeriod(period)) {
      throw new BadRequestException('Kỳ kế hoạch không hợp lệ.');
    }
    const { start, end } = periodRange(period);
    const exists = await this.findPeriod(actor, period);
    if (exists) {
      throw new ConflictException(
        `Đã có kế hoạch ${periodLabel(period)} (${exists.code}).`,
      );
    }
    try {
      const plan = await this.planModel.create({
        departmentId: actor.departmentId,
        ...period,
        code: periodCode(period),
        title: dto.title || `Kế hoạch ${periodLabel(period)}`,
        basis: dto.basis ?? '',
        startDate: start,
        endDate: end,
        createdById: actor.id,
        log: [this.entry(actor, 'CREATED')],
      });
      return {
        message: 'Đã tạo kế hoạch.',
        data: { id: String(plan._id), code: plan.code },
      };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException(`Đã có kế hoạch ${periodLabel(period)}.`);
      }
      throw err;
    }
  }

  async update(jwt: JwtPayloadUser, id: string, dto: UpdatePlanDto) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const notes: string[] = [];
    if (dto.title !== undefined && dto.title !== plan.title) {
      notes.push(`Tên: ${plan.title} → ${dto.title}`);
      plan.title = dto.title;
    }
    if (dto.basis !== undefined && dto.basis !== plan.basis) {
      notes.push('Sửa căn cứ');
      plan.basis = dto.basis;
    }
    if (!notes.length) return { message: 'Không có thay đổi.', data: { id } };
    plan.log.push(this.entry(actor, 'UPDATED', notes.join('\n')));
    await plan.save();
    return { message: 'Đã cập nhật kế hoạch.', data: { id } };
  }

  async issue(jwt: JwtPayloadUser, id: string) {
    const actor = await this.manager(jwt);
    if (!actor.isHead) {
      throw new ForbiddenException('Chỉ Trưởng ban ban hành kế hoạch.');
    }
    const plan = await this.requirePlan(actor, id);
    if (plan.status === 'ISSUED') {
      throw new ConflictException('Kế hoạch đã ban hành.');
    }
    if (!plan.items.length) {
      throw new BadRequestException('Kế hoạch chưa có nội dung nào.');
    }
    plan.status = 'ISSUED';
    plan.issuedById = actor.id;
    plan.issuedAt = new Date();
    plan.log.push(this.entry(actor, 'ISSUED'));
    await plan.save();
    return { message: 'Đã ban hành kế hoạch.', data: { id } };
  }

  // ============================================================ nội dung

  async addItem(jwt: JwtPayloadUser, id: string, dto: PlanItemDto) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    if (!dto.title) {
      throw new BadRequestException('Nội dung không được để trống.');
    }
    if (dto.origin === 'UPPER' && !dto.basis) {
      throw new BadRequestException(
        'Nhiệm vụ cấp trên giao cần ghi căn cứ (văn bản, chỉ thị).',
      );
    }
    const ownerId = await this.assertOwner(actor, dto.ownerId);
    const fieldId = await this.fields.assertUsable(dto.fieldId);
    const [code] = await this.reserveCodes(plan, 1);
    const item = {
      _id: new Types.ObjectId(),
      code,
      rootCode: code,
      title: dto.title,
      output: dto.output ?? '',
      basis: dto.basis ?? '',
      note: dto.note ?? '',
      ownerId,
      fieldId,
      dueDate: dto.dueDate ?? null,
      originalDueDate: dto.dueDate ?? null,
      weight: dto.weight ?? 1,
      origin: dto.origin ?? 'MANUAL',
      sourcePlanId: null,
      sourceItemId: null,
      taskIds: [],
    };
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $push: {
          items: item,
          log: this.entry(actor, 'ITEM_ADDED', `${code}: ${dto.title}`),
        },
      },
    );
    return {
      message: 'Đã thêm nội dung.',
      data: { id, itemId: String(item._id) },
    };
  }

  async updateItem(
    jwt: JwtPayloadUser,
    id: string,
    itemId: string,
    dto: PlanItemDto,
  ) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const item = this.requireItem(plan, itemId);
    const set: Record<string, unknown> = {};
    const notes: string[] = [];
    const change = (
      field: string,
      label: string,
      from: string | number | null | undefined,
      to: string | number | null | undefined,
    ) => {
      if ((from ?? '') === (to ?? '')) return;
      set[`items.$[i].${field}`] = to;
      notes.push(
        `${label}: ${String(from ?? '') || '(trống)'} → ${String(to ?? '') || '(trống)'}`,
      );
    };
    if (dto.title !== undefined)
      change('title', 'Nội dung', item.title, dto.title);
    if (dto.output !== undefined)
      change('output', 'Sản phẩm', item.output, dto.output);
    if (dto.basis !== undefined)
      change('basis', 'Căn cứ', item.basis, dto.basis);
    if (dto.note !== undefined) change('note', 'Ghi chú', item.note, dto.note);
    if (dto.weight !== undefined)
      change('weight', 'Trọng số', item.weight, dto.weight);
    if (dto.dueDate !== undefined) {
      const due = dto.dueDate || null;
      change('dueDate', 'Hạn', item.dueDate, due);
      if (!item.originalDueDate && due) set['items.$[i].originalDueDate'] = due;
    }
    if (dto.fieldId !== undefined && !sameId(dto.fieldId, item.fieldId)) {
      const fieldId = await this.fields.assertUsable(dto.fieldId);
      set['items.$[i].fieldId'] = fieldId;
      notes.push(
        `Lĩnh vực: ${(await this.fields.nameOf(item.fieldId)) || '(trống)'} → ${(await this.fields.nameOf(fieldId)) || '(trống)'}`,
      );
    }
    if (dto.ownerId !== undefined) {
      const ownerId = await this.assertOwner(actor, dto.ownerId);
      if (!sameId(ownerId, item.ownerId) && (ownerId || item.ownerId)) {
        const names = await this.people([item.ownerId, ownerId]);
        set['items.$[i].ownerId'] = ownerId;
        notes.push(
          `Chủ trì: ${names.get(String(item.ownerId))?.name ?? '(trống)'} → ${names.get(String(ownerId))?.name ?? '(trống)'}`,
        );
      }
    }
    if (!notes.length) return { message: 'Không có thay đổi.', data: { id } };
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $set: set,
        $push: {
          log: this.entry(
            actor,
            'ITEM_UPDATED',
            `${item.code}\n${notes.join('\n')}`,
          ),
        },
      },
      { arrayFilters: [{ 'i._id': item._id }] },
    );
    return { message: 'Đã cập nhật nội dung.', data: { id } };
  }

  async removeItem(jwt: JwtPayloadUser, id: string, itemId: string) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const item = this.requireItem(plan, itemId);
    const used = await this.planModel.exists({
      'items.sourceItemId': item._id,
    });
    if (used) {
      throw new ConflictException(
        'Nội dung đã được kế thừa / chuyển sang kỳ khác - không xoá được để giữ lịch sử. Có thể sửa ghi chú hoặc đặt hạn mới.',
      );
    }
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $pull: { items: { _id: item._id } },
        $push: {
          log: this.entry(actor, 'ITEM_REMOVED', `${item.code}: ${item.title}`),
        },
      },
    );
    return { message: 'Đã xoá nội dung.', data: { id } };
  }

  async linkTask(
    jwt: JwtPayloadUser,
    id: string,
    itemId: string,
    dto: LinkTaskDto,
  ) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const item = this.requireItem(plan, itemId);
    const task = await this.requireVisibleTask(actor, dto.taskId);
    if (item.taskIds.some((t) => sameId(t, task._id))) {
      return { message: 'Nhiệm vụ đã gắn với nội dung này.', data: { id } };
    }
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $addToSet: { 'items.$[i].taskIds': task._id },
        $push: {
          log: this.entry(
            actor,
            'TASK_LINKED',
            `${item.code} ← ${task.code ?? ''} ${task.content}`.trim(),
          ),
        },
      },
      { arrayFilters: [{ 'i._id': item._id }] },
    );
    return { message: 'Đã gắn nhiệm vụ vào kế hoạch.', data: { id } };
  }

  async unlinkTask(
    jwt: JwtPayloadUser,
    id: string,
    itemId: string,
    taskId: string,
  ) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const item = this.requireItem(plan, itemId);
    const linked = item.taskIds.find((t) => sameId(t, taskId));
    if (!linked) throw new NotFoundException('Nhiệm vụ không gắn ở đây.');
    const task = await this.taskModel
      .findById(linked)
      .select('code content')
      .lean();
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $pull: { 'items.$[i].taskIds': linked },
        $push: {
          log: this.entry(
            actor,
            'TASK_UNLINKED',
            `${item.code} ✕ ${task?.code ?? ''} ${task?.content ?? ''}`.trim(),
          ),
        },
      },
      { arrayFilters: [{ 'i._id': item._id }] },
    );
    return { message: 'Đã bỏ gắn nhiệm vụ.', data: { id } };
  }

  // ================================================ kế thừa / đề xuất

  /**
   * Đề xuất đưa vào kỳ này (C2, C3):
   * - upper: nội dung kỳ trên chưa xong, chưa có ở kỳ này; `due` = hạn rơi
   *   vào / trước hết kỳ này (đánh dấu sẵn).
   * - carry: nội dung kỳ trước cùng cấp chưa xong, chưa chuyển đi đâu.
   * - tasks: nhiệm vụ đang mở đến hạn trong / trước hết kỳ, chưa gắn ở kỳ này.
   */
  async suggestions(jwt: JwtPayloadUser, id: string) {
    const actor = await this.tasks.loadActor(jwt);
    const plan = await this.requirePlan(actor, id);
    const data = await this.collectSuggestions(actor, plan);
    const people = await this.people([
      ...data.upper.map((x) => x.item.ownerId),
      ...data.carry.map((x) => x.item.ownerId),
      ...data.tasks.map((t) => t.handlerId ?? t.ownerId),
    ]);
    const itemView = (
      x: { item: LeanItem; plan: LeanPlan; progress: number },
      due: boolean,
    ) => ({
      id: String(x.item._id),
      code: x.item.code,
      rootCode: x.item.rootCode,
      title: x.item.title,
      dueDate: x.item.dueDate,
      originalDueDate: x.item.originalDueDate,
      owner: people.get(String(x.item.ownerId))?.name ?? null,
      progress: x.progress,
      planCode: x.plan.code,
      due,
    });
    return {
      message: 'OK',
      data: {
        upperPlan: data.upperPlan
          ? { id: String(data.upperPlan._id), code: data.upperPlan.code }
          : null,
        previousPlan: data.previousPlan
          ? { id: String(data.previousPlan._id), code: data.previousPlan.code }
          : null,
        upper: data.upper.map((x) =>
          itemView(x, !x.item.dueDate || x.item.dueDate <= plan.endDate),
        ),
        carry: data.carry.map((x) => itemView(x, true)),
        tasks: data.tasks.map((t) => ({
          id: String(t._id),
          code: t.code ?? null,
          title: t.content,
          dueDate: t.dueDate ?? null,
          originalDueDate: t.originalDueDate ?? null,
          owner: people.get(String(t.handlerId ?? t.ownerId))?.name ?? null,
          progress: t.progress,
          status: t.status,
          due: true,
        })),
      },
    };
  }

  async importItems(jwt: JwtPayloadUser, id: string, dto: ImportPlanItemsDto) {
    const actor = await this.manager(jwt);
    const plan = await this.requirePlan(actor, id);
    const data = await this.collectSuggestions(actor, plan);
    const want = (ids?: string[]) => new Set(ids ?? []);
    const upper = want(dto.upper);
    const carry = want(dto.carry);
    const tasks = want(dto.tasks);

    const picked = {
      upper: data.upper.filter((x) => upper.has(String(x.item._id))),
      carry: data.carry.filter((x) => carry.has(String(x.item._id))),
      tasks: data.tasks.filter((t) => tasks.has(String(t._id))),
    };
    const total =
      picked.upper.length + picked.carry.length + picked.tasks.length;
    if (!total) {
      throw new BadRequestException(
        'Chưa chọn nội dung nào, hoặc nội dung đã chọn không còn hợp lệ (đã đưa vào kỳ này).',
      );
    }
    const codes = await this.reserveCodes(plan, total);
    let n = 0;
    const copy = (
      x: { item: LeanItem; plan: LeanPlan },
      origin: PlanItemOrigin,
    ) => ({
      _id: new Types.ObjectId(),
      code: codes[n++],
      rootCode: x.item.rootCode,
      title: x.item.title,
      output: x.item.output,
      basis: x.item.basis,
      note: '',
      ownerId: x.item.ownerId,
      fieldId: x.item.fieldId ?? null,
      dueDate: x.item.dueDate,
      // Chuyển kỳ / kế thừa luôn giữ hạn gốc (C3).
      originalDueDate: x.item.originalDueDate ?? x.item.dueDate,
      weight: x.item.weight,
      origin,
      sourcePlanId: x.plan._id,
      sourceItemId: x.item._id,
      taskIds: x.item.taskIds,
    });
    const items = [
      ...picked.upper.map((x) => copy(x, 'INHERITED')),
      ...picked.carry.map((x) => copy(x, 'CARRIED')),
      ...picked.tasks.map((t) => {
        const code = codes[n++];
        return {
          _id: new Types.ObjectId(),
          code,
          rootCode: code,
          title: t.content,
          output: '',
          basis: '',
          note: '',
          ownerId: t.ownerId ?? null,
          fieldId: t.fieldId ?? null,
          dueDate: t.dueDate ?? null,
          originalDueDate: t.originalDueDate ?? t.dueDate ?? null,
          weight: 1,
          origin: 'TASK' as const,
          sourcePlanId: null,
          sourceItemId: null,
          taskIds: [t._id],
        };
      }),
    ];
    const note = [
      picked.upper.length
        ? `Kế thừa từ ${data.upperPlan?.code}: ${picked.upper.map((x) => x.item.code).join(', ')}`
        : '',
      picked.carry.length
        ? `Chuyển từ ${data.previousPlan?.code}: ${picked.carry.map((x) => x.item.code).join(', ')}`
        : '',
      picked.tasks.length
        ? `Nhiệm vụ: ${picked.tasks.map((t) => t.code ?? t.content).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    await this.planModel.updateOne(
      { _id: plan._id },
      {
        $push: {
          items: { $each: items },
          log: this.entry(actor, 'IMPORTED', note),
        },
      },
    );
    return {
      message: `Đã đưa ${total} nội dung vào kế hoạch.`,
      data: { id },
    };
  }

  private async collectSuggestions(actor: Actor, plan: PlanDocument) {
    const period = periodOf(plan);
    const up = parentPeriod(period);
    const [upperPlan, previousPlan] = await Promise.all([
      up ? this.findPeriod(actor, up) : null,
      this.findPeriod(actor, previousPeriod(period)),
    ]);
    const family = [upperPlan, previousPlan].filter((p): p is LeanPlan =>
      Boolean(p),
    );
    const index = await this.index(family);

    const here = new Set(plan.items.map((i) => i.rootCode));
    const hereTasks = new Set(plan.items.flatMap((i) => i.taskIds.map(String)));

    const carry = (previousPlan?.items ?? [])
      .filter((item) => !index.carriedTo(item) && !here.has(item.rootCode))
      .map((item) => ({
        item,
        plan: previousPlan!,
        progress: index.progress(item),
      }))
      .filter((x) => x.progress < 100);
    const carryRoots = new Set(carry.map((x) => x.item.rootCode));

    const upper = (upperPlan?.items ?? [])
      .filter(
        (item) => !here.has(item.rootCode) && !carryRoots.has(item.rootCode),
      )
      .map((item) => ({
        item,
        plan: upperPlan!,
        progress: index.progress(item),
      }))
      .filter((x) => x.progress < 100)
      .sort((a, b) =>
        (a.item.dueDate ?? '9999').localeCompare(b.item.dueDate ?? '9999'),
      );

    const covered = new Set([
      ...hereTasks,
      ...[...upper, ...carry].flatMap((x) => x.item.taskIds.map(String)),
    ]);
    const tasks = (
      await this.taskModel
        .find({
          $and: [
            this.tasks.visibility(actor),
            {
              status: { $in: ['IN_PROGRESS', 'PENDING_CONFIRMATION'] },
              dueDate: { $ne: null, $lte: plan.endDate },
            },
          ],
        })
        .select(TASK_FIELDS)
        .sort({ dueDate: 1 })
        .limit(300)
        .lean<LeanTask[]>()
    ).filter((t) => !covered.has(String(t._id)));

    return { upperPlan, previousPlan, upper, carry, tasks };
  }

  // ============================================================ tiện ích

  private canManage(actor: Actor) {
    return actor.isHead || actor.isDeputy;
  }

  private async manager(jwt: JwtPayloadUser) {
    const actor = await this.tasks.loadActor(jwt);
    if (!this.canManage(actor)) {
      throw new ForbiddenException('Chỉ Trưởng ban, Phó ban lập kế hoạch.');
    }
    return actor;
  }

  private async requirePlan(actor: Actor, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy kế hoạch.');
    }
    const plan = await this.planModel.findOne({
      _id: new Types.ObjectId(id),
      departmentId: actor.departmentId,
    });
    if (!plan) throw new NotFoundException('Không tìm thấy kế hoạch.');
    return plan;
  }

  private requireItem(plan: PlanDocument, itemId: string) {
    const item = Types.ObjectId.isValid(itemId) ? plan.items.id(itemId) : null;
    if (!item) throw new NotFoundException('Không tìm thấy nội dung.');
    return item;
  }

  private async requireVisibleTask(actor: Actor, taskId: string) {
    const task = await this.taskModel
      .findOne({
        $and: [
          { _id: new Types.ObjectId(taskId) },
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
    return task;
  }

  private async assertOwner(actor: Actor, ownerId?: string | null) {
    if (!ownerId) return null;
    const ok = await this.userModel.exists({
      _id: new Types.ObjectId(ownerId),
      departmentId: actor.departmentId,
      isActive: true,
    });
    if (!ok) {
      throw new BadRequestException(
        'Người chủ trì phải là người đang hoạt động trong Ban.',
      );
    }
    return new Types.ObjectId(ownerId);
  }

  private findPeriod(actor: Actor, p: PlanPeriod) {
    return this.planModel
      .findOne({
        departmentId: actor.departmentId,
        level: p.level,
        year: p.year,
        period: p.period,
      })
      .lean<LeanPlan>();
  }

  /** Kế hoạch cấp ngay dưới thuộc kỳ này. */
  private async childPlans(actor: Actor, plan: PlanDocument) {
    const level = PLAN_LEVELS[LEVEL_ORDER[plan.level] + 1];
    if (!level) return [];
    const candidates = await this.planModel
      .find({
        departmentId: actor.departmentId,
        level,
        startDate: { $lte: plan.endDate },
        endDate: { $gte: plan.startDate },
      })
      .lean<LeanPlan[]>();
    return candidates
      .filter((c) => {
        const up = parentPeriod(periodOf(c));
        return (
          up?.year === plan.year &&
          up.period === plan.period &&
          up.level === plan.level
        );
      })
      .sort((a, b) => a.year - b.year || a.period - b.period);
  }

  /** Mã nội dung kế tiếp - giữ chỗ nguyên tử bằng $inc. */
  private async reserveCodes(plan: PlanDocument, count: number) {
    const updated = await this.planModel
      .findOneAndUpdate(
        { _id: plan._id },
        { $inc: { itemSeq: count } },
        { new: true, projection: { itemSeq: 1 } },
      )
      .lean();
    const last = updated?.itemSeq ?? count;
    return Array.from(
      { length: count },
      (_, i) => `${plan.code}.${String(last - count + i + 1).padStart(2, '0')}`,
    );
  }

  /**
   * Nạp các kế hoạch con cháu (theo liên kết kế thừa / chuyển tiếp) và nhiệm
   * vụ để tính tiến độ của `plans`.
   */
  private async index(plans: LeanPlan[]) {
    const all = new Map(plans.map((p) => [String(p._id), p]));
    let frontier = plans.flatMap((p) => p.items.map((i) => i._id));
    for (let depth = 0; frontier.length && depth < 60; depth++) {
      const found = await this.planModel
        .find({
          _id: { $nin: [...all.keys()].map((k) => new Types.ObjectId(k)) },
          'items.sourceItemId': { $in: frontier },
        })
        .lean<LeanPlan[]>();
      frontier = [];
      for (const p of found) {
        all.set(String(p._id), p);
        frontier.push(...p.items.map((i) => i._id));
      }
    }
    const family = [...all.values()];
    const taskIds = [
      ...new Set(
        family.flatMap((p) => p.items.flatMap((i) => i.taskIds.map(String))),
      ),
    ];
    const tasks = taskIds.length
      ? await this.taskModel
          .find({ _id: { $in: taskIds.map((t) => new Types.ObjectId(t)) } })
          .select(TASK_FIELDS)
          .lean<LeanTask[]>()
      : [];
    return new ProgressIndex(
      family,
      new Map(tasks.map((t) => [String(t._id), t])),
    );
  }

  private summary(plan: LeanPlan, index: ProgressIndex, today: string) {
    const states = plan.items.map((i) => index.state(i, today));
    return {
      _id: String(plan._id),
      code: plan.code,
      title: plan.title,
      level: plan.level,
      year: plan.year,
      period: plan.period,
      periodLabel: periodLabel(periodOf(plan)),
      startDate: plan.startDate,
      endDate: plan.endDate,
      status: plan.status,
      itemCount: plan.items.length,
      doneCount: states.filter((s) => s === 'DONE').length,
      overdueCount: states.filter((s) => s === 'OVERDUE').length,
      progress: index.planProgress(plan),
    };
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
