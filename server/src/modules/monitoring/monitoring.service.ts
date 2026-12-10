import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import type { JwtPayloadUser } from '@/common/interfaces/jwt-payload-user.interface';
import { NotificationsService } from '@/modules/notifications/notifications.service';
import { PlansService } from '@/modules/plans/plans.service';
import { DossiersService } from '@/modules/dossiers/dossiers.service';
import { Task, TaskDocument } from '@/modules/tasks/schemas/task.schema';
import {
  BUSINESS_TIMEZONE,
  type TaskStatus,
  type TaskType,
} from '@/modules/tasks/task.constants';
import { TasksService, personName } from '@/modules/tasks/tasks.service';
import { User, UserDocument } from '@/modules/users/schemas/user.schema';
import {
  DashboardQueryDto,
  UpdateAlertSettingsDto,
} from './dto/monitoring.dto';
import {
  AlertSettings,
  AlertSettingsDocument,
  DEFAULT_ALERT_SETTINGS,
} from './schemas/alert-settings.schema';

const DAY = 86_400_000;

type LeanTask = {
  _id: Types.ObjectId;
  departmentId: Types.ObjectId;
  code?: string;
  content: string;
  type: TaskType | null;
  fieldId?: Types.ObjectId | null;
  status: TaskStatus;
  workState?: string | null;
  progress: number;
  dueDate?: string | null;
  ownerId: Types.ObjectId;
  handlerId?: Types.ObjectId | null;
  assignerId?: Types.ObjectId | null;
  extensionRequest?: unknown;
  reportedAt?: Date | null;
  completedAt?: Date | null;
};

/** Nhóm loại trừ nhau - cộng lại đúng bằng tổng (quá hạn không đếm trùng). */
type Bucket =
  | 'REVIEW'
  | 'NOT_STARTED'
  | 'ACTIVE'
  | 'WAITING'
  | 'CONFIRMING'
  | 'OVERDUE'
  | 'COMPLETED';

const OPEN: TaskStatus[] = ['IN_PROGRESS', 'PENDING_CONFIRMATION'];
const FIELDS =
  'departmentId code content type fieldId status workState progress dueDate ownerId handlerId assignerId extensionRequest reportedAt completedAt';

function ymdIn(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function daysBetween(from: string, to: string) {
  const [a, b] = [from, to].map((ymd) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  });
  return Math.round((b - a) / DAY);
}

function shiftYmd(ymd: string, days: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY)
    .toISOString()
    .slice(0, 10);
}

function dmy(ymd?: string | null) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Mốc nhắc cho một hạn còn `left` ngày (âm = đã quá). Mốc "còn N ngày" bắt
 * theo ngưỡng nhỏ nhất ≥ số ngày còn lại; quá hạn nhắc lại theo vòng.
 */
function alertStage(
  left: number,
  s: {
    thresholds: number[];
    dueToday: boolean;
    overdue: boolean;
    overdueRepeatDays: number;
  },
): { stage: string; title: string; overdue: boolean } | null {
  if (left > 0) {
    const hit = [...s.thresholds].sort((a, b) => a - b).find((n) => left <= n);
    return hit === undefined
      ? null
      : { stage: `D${hit}`, title: `Còn ${left} ngày đến hạn`, overdue: false };
  }
  if (left === 0) {
    return s.dueToday
      ? { stage: 'D0', title: 'Đến hạn hôm nay', overdue: false }
      : null;
  }
  if (!s.overdue) return null;
  const late = -left;
  const round =
    s.overdueRepeatDays > 0 ? Math.floor((late - 1) / s.overdueRepeatDays) : 0;
  return { stage: `OD${round}`, title: `Quá hạn ${late} ngày`, overdue: true };
}

function isOverdue(t: LeanTask, today: string) {
  return OPEN.includes(t.status) && Boolean(t.dueDate) && t.dueDate! < today;
}

function bucketOf(t: LeanTask, today: string): Bucket {
  if (t.status === 'COMPLETED') return 'COMPLETED';
  if (isOverdue(t, today)) return 'OVERDUE';
  if (t.status === 'PENDING_CONFIRMATION') return 'CONFIRMING';
  if (t.status === 'IN_PROGRESS') {
    const ws = t.workState ?? (t.progress > 0 ? 'ACTIVE' : 'NOT_STARTED');
    return ws === 'WAITING'
      ? 'WAITING'
      : ws === 'ACTIVE'
        ? 'ACTIVE'
        : 'NOT_STARTED';
  }
  return 'REVIEW';
}

/**
 * Màn hình điều hành (E1) và cảnh báo, nhắc việc (E2). Số liệu chỉ đọc, lấy
 * theo đúng phạm vi xem nhiệm vụ của người hỏi.
 */
@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(AlertSettings.name)
    private readonly settingsModel: Model<AlertSettingsDocument>,
    private readonly tasks: TasksService,
    private readonly plans: PlansService,
    private readonly dossiers: DossiersService,
    private readonly notifications: NotificationsService,
  ) {}

  // ======================================================== điều hành

  async dashboard(jwt: JwtPayloadUser, query: DashboardQueryDto) {
    const actor = await this.tasks.loadActor(jwt);
    const settings = await this.settingsOf(actor.departmentId);
    const today = ymdIn(new Date());
    const soonEnd = shiftYmd(today, settings.dueSoonDays);

    const and: Record<string, unknown>[] = [
      this.tasks.visibility(actor),
      { status: { $nin: ['DRAFT', 'CANCELLED'] } },
    ];
    if (query.type) and.push({ type: query.type });
    if (query.fieldId) and.push({ fieldId: new Types.ObjectId(query.fieldId) });
    if (query.personId) {
      const p = new Types.ObjectId(query.personId);
      and.push({
        $or: [{ ownerId: p }, { handlerId: p }, { collaboratorIds: p }],
      });
    }
    if (query.from || query.to) {
      const range = {
        ...(query.from ? { $gte: query.from } : {}),
        ...(query.to ? { $lte: query.to } : {}),
      };
      // Trong kỳ = hạn rơi vào kỳ, cộng việc tồn (còn mở, hạn trước kỳ).
      and.push({
        $or: [
          { dueDate: range },
          ...(query.from
            ? [{ status: { $in: OPEN }, dueDate: { $lt: query.from } }]
            : []),
        ],
      });
    }
    const rows = await this.taskModel
      .find({ $and: and })
      .select(FIELDS)
      .lean<LeanTask[]>();

    const counts: Record<Bucket, number> = {
      REVIEW: 0,
      NOT_STARTED: 0,
      ACTIVE: 0,
      WAITING: 0,
      CONFIRMING: 0,
      OVERDUE: 0,
      COMPLETED: 0,
    };
    let onTime = 0;
    for (const t of rows) {
      const b = bucketOf(t, today);
      counts[b]++;
      if (b === 'COMPLETED' && this.onTime(t)) onTime++;
    }

    const handler = (t: LeanTask) => t.handlerId ?? t.ownerId;
    const byDue = (a: LeanTask, b: LeanTask) =>
      (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');
    const open = rows.filter((t) => OPEN.includes(t.status));
    const groups = {
      overdue: open.filter((t) => isOverdue(t, today)).sort(byDue),
      dueSoon: open
        .filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= soonEnd)
        .sort(byDue),
      waiting: rows
        .filter((t) => t.status === 'IN_PROGRESS' && t.workState === 'WAITING')
        .sort(byDue),
      pending: rows
        .filter(
          (t) =>
            t.status === 'PENDING_REVIEW' ||
            t.status === 'PENDING_CONFIRMATION' ||
            Boolean(t.extensionRequest),
        )
        .sort(byDue),
    };

    // Theo người xử lý chính.
    const perPerson = new Map<
      string,
      {
        id: Types.ObjectId;
        total: number;
        open: number;
        overdue: number;
        completed: number;
        onTime: number;
        progressSum: number;
      }
    >();
    for (const t of rows) {
      const id = handler(t);
      const key = String(id);
      const row = perPerson.get(key) ?? {
        id,
        total: 0,
        open: 0,
        overdue: 0,
        completed: 0,
        onTime: 0,
        progressSum: 0,
      };
      row.total++;
      if (OPEN.includes(t.status)) {
        row.open++;
        row.progressSum += t.progress || 0;
        if (isOverdue(t, today)) row.overdue++;
      }
      if (t.status === 'COMPLETED') {
        row.completed++;
        if (this.onTime(t)) row.onTime++;
      }
      perPerson.set(key, row);
    }
    const ids = [...perPerson.values()].map((p) => p.id);
    const allIds = [
      ...ids,
      ...Object.values(groups).flatMap((g) => g.slice(0, 8).map(handler)),
    ];
    const people = await this.userModel
      .find({ _id: { $in: allIds } })
      .select('username fullName rank position')
      .lean();
    const name = new Map(people.map((p) => [String(p._id), personName(p)]));

    const byType = (['KEY', 'REGULAR', 'UNEXPECTED', null] as const).map(
      (type) => {
        const list = rows.filter((t) => (t.type ?? null) === type);
        const progress = list.length
          ? Math.round(
              list.reduce(
                (s, t) =>
                  s + (t.status === 'COMPLETED' ? 100 : t.progress || 0),
                0,
              ) / list.length,
            )
          : 0;
        return {
          type,
          total: list.length,
          completed: list.filter((t) => t.status === 'COMPLETED').length,
          overdue: list.filter((t) => isOverdue(t, today)).length,
          progress,
        };
      },
    );

    // Theo lĩnh vực (A3): bấm vào một lĩnh vực là lọc cả trang theo nó.
    const fieldMap = new Map<string, LeanTask[]>();
    for (const t of rows) {
      const key = t.fieldId ? String(t.fieldId) : '';
      fieldMap.set(key, [...(fieldMap.get(key) ?? []), t]);
    }
    const byField = [...fieldMap.entries()]
      .map(([fieldId, list]) => ({
        fieldId: fieldId || null,
        total: list.length,
        completed: list.filter((t) => t.status === 'COMPLETED').length,
        open: list.filter((t) => OPEN.includes(t.status)).length,
        overdue: list.filter((t) => isOverdue(t, today)).length,
        progress: Math.round(
          list.reduce(
            (s, t) => s + (t.status === 'COMPLETED' ? 100 : t.progress || 0),
            0,
          ) / list.length,
        ),
      }))
      .sort((a, b) => b.total - a.total);

    const brief = (t: LeanTask) => ({
      _id: String(t._id),
      code: t.code ?? null,
      content: t.content,
      status: t.status,
      workState: t.workState ?? null,
      progress: t.progress,
      dueDate: t.dueDate ?? null,
      daysLeft: t.dueDate ? daysBetween(today, t.dueDate) : null,
      handler: name.get(String(handler(t))) ?? '',
      extensionPending: Boolean(t.extensionRequest),
    });

    return {
      message: 'OK',
      data: {
        today,
        dueSoonDays: settings.dueSoonDays,
        total: rows.length,
        counts,
        onTime,
        alerts: Object.fromEntries(
          Object.entries(groups).map(([key, list]) => [
            key,
            { count: list.length, items: list.slice(0, 8).map(brief) },
          ]),
        ),
        byPerson: [...perPerson.values()]
          .map((p) => ({
            id: String(p.id),
            name: name.get(String(p.id)) ?? '',
            total: p.total,
            open: p.open,
            overdue: p.overdue,
            completed: p.completed,
            onTime: p.onTime,
            avgProgress: p.open ? Math.round(p.progressSum / p.open) : null,
          }))
          .sort((a, b) => b.overdue - a.overdue || b.open - a.open),
        byType,
        byField,
        plans: await this.plans.currentPlans(actor),
      },
    };
  }

  // ======================================================== cấu hình

  async getSettings(jwt: JwtPayloadUser) {
    const actor = await this.tasks.loadActor(jwt);
    return {
      message: 'OK',
      data: {
        ...(await this.settingsOf(actor.departmentId)),
        canEdit: actor.isHead,
      },
    };
  }

  async updateSettings(jwt: JwtPayloadUser, dto: UpdateAlertSettingsDto) {
    const actor = await this.tasks.loadActor(jwt);
    if (!actor.isHead) {
      throw new ForbiddenException('Chỉ Trưởng ban chỉnh ngưỡng cảnh báo.');
    }
    const set: Record<string, unknown> = { updatedById: actor.id };
    if (dto.thresholds !== undefined) {
      set.thresholds = [...new Set(dto.thresholds)].sort((a, b) => b - a);
    }
    for (const key of [
      'dueToday',
      'overdue',
      'overdueRepeatDays',
      'dueSoonDays',
    ] as const) {
      if (dto[key] !== undefined) set[key] = dto[key];
    }
    await this.settingsModel.updateOne(
      { departmentId: actor.departmentId },
      { $set: set },
      { upsert: true },
    );
    return { message: 'Đã lưu ngưỡng cảnh báo.' };
  }

  private async settingsOf(departmentId: Types.ObjectId) {
    const doc = await this.settingsModel.findOne({ departmentId }).lean();
    return {
      thresholds: doc?.thresholds?.length
        ? doc.thresholds
        : DEFAULT_ALERT_SETTINGS.thresholds,
      dueToday: doc?.dueToday ?? DEFAULT_ALERT_SETTINGS.dueToday,
      overdue: doc?.overdue ?? DEFAULT_ALERT_SETTINGS.overdue,
      overdueRepeatDays:
        doc?.overdueRepeatDays ?? DEFAULT_ALERT_SETTINGS.overdueRepeatDays,
      dueSoonDays: doc?.dueSoonDays ?? DEFAULT_ALERT_SETTINGS.dueSoonDays,
    };
  }

  // ======================================================== nhắc hạn

  /**
   * Nhắc hạn (C7, E2). Chạy định kỳ, chạy lại bao nhiêu lần cũng được: mỗi
   * mốc của một hạn có khoá chống trùng riêng (`deadline:<id>:<hạn>:<mốc>`) -
   * gia hạn thì hạn đổi, các mốc được nhắc lại theo hạn mới.
   *
   * Mốc "còn N ngày" bắt theo ngưỡng nhỏ nhất ≥ số ngày còn lại, nên server
   * tắt đúng hôm có mốc thì lần chạy sau vẫn nhắc (với số ngày thực tế).
   */
  async runDeadlineAlerts() {
    const today = ymdIn(new Date());
    const settingsByDept = new Map<
      string,
      Awaited<ReturnType<MonitoringService['settingsOf']>>
    >();
    const tasks = await this.taskModel
      .find({
        status: 'IN_PROGRESS',
        dueDate: { $ne: null, $lte: shiftYmd(today, 60) },
      })
      .select(FIELDS)
      .lean<LeanTask[]>();

    const headsByDept = new Map<string, Types.ObjectId[]>();
    let sent = 0;
    for (const t of tasks) {
      const dept = String(t.departmentId);
      if (!settingsByDept.has(dept)) {
        settingsByDept.set(dept, await this.settingsOf(t.departmentId));
      }
      const s = settingsByDept.get(dept)!;
      const left = daysBetween(today, t.dueDate!);
      const href = `/tasks/${String(t._id)}`;
      const label = `${t.code ?? ''} ${t.content}`.trim();
      const handler = t.handlerId ?? t.ownerId;
      const hit = alertStage(left, s);
      if (!hit) continue;
      const stage = hit.stage;
      const title = `${hit.title}: ${t.code ?? ''}`.trim();
      let recipients: Array<Types.ObjectId | null | undefined> = [handler];

      if (hit.overdue) {
        // Quá hạn (C7): báo cả chủ trì, người giao, Phó ban phụ trách người
        // xử lý / chủ trì, và Trưởng ban.
        recipients = [
          handler,
          t.ownerId,
          t.assignerId,
          ...(await this.supervisorsOf([handler, t.ownerId])),
          ...(await this.headsOf(t.departmentId, headsByDept)),
        ];
      }

      const key = `deadline:${String(t._id)}:${t.dueDate}:${stage}`;
      await this.notifications.notify(
        recipients.map((userId) => ({
          userId,
          kind: 'DEADLINE' as const,
          title,
          body: `${label} - hạn ${dmy(t.dueDate)}`,
          href,
          dedupeKey: key,
        })),
      );
      sent++;
    }
    if (sent) this.logger.log(`Nhắc hạn: xét ${sent} nhiệm vụ đến mốc.`);

    // Hạn của hồ sơ chuyên ngành (D4): mốc, đăng kiểm / bảo hiểm / kiểm kê,
    // hạn khắc phục. Báo người phụ trách + người lập; quá hạn báo thêm
    // Trưởng ban. Cùng ngưỡng với nhiệm vụ.
    let dossierSent = 0;
    for (const d of await this.dossiers.deadlines(shiftYmd(today, 60))) {
      const dept = String(d.departmentId);
      if (!settingsByDept.has(dept)) {
        settingsByDept.set(dept, await this.settingsOf(d.departmentId));
      }
      const hit = alertStage(
        daysBetween(today, d.dueDate),
        settingsByDept.get(dept)!,
      );
      if (!hit) continue;
      const recipients = hit.overdue
        ? [
            ...d.recipients,
            ...(await this.headsOf(d.departmentId, headsByDept)),
          ]
        : d.recipients;
      await this.notifications.notify(
        recipients.map((userId) => ({
          userId,
          kind: 'DEADLINE' as const,
          title: `${hit.title}: ${d.code}`,
          body: this.dossiers.labelOf(d),
          href: this.dossiers.hrefOf(d.dossierId),
          dedupeKey: `dossier:${String(d.dossierId)}:${d.key}:${hit.stage}`,
        })),
      );
      dossierSent++;
    }
    if (dossierSent) {
      this.logger.log(`Nhắc hạn: xét ${dossierSent} hạn hồ sơ đến mốc.`);
    }
  }

  private async supervisorsOf(ids: Types.ObjectId[]) {
    const rows = await this.userModel
      .find({ _id: { $in: ids }, supervisorId: { $ne: null } })
      .select('supervisorId')
      .lean();
    return rows.map((r) => r.supervisorId as Types.ObjectId);
  }

  private async headsOf(
    departmentId: Types.ObjectId,
    cache: Map<string, Types.ObjectId[]>,
  ) {
    const key = String(departmentId);
    if (!cache.has(key)) {
      const heads = await this.userModel
        .find({
          departmentId,
          isActive: true,
          'roleAssignments.roleCode': 'HEAD',
        })
        .select('_id')
        .lean();
      cache.set(
        key,
        heads.map((h) => h._id),
      );
    }
    return cache.get(key)!;
  }

  private onTime(t: LeanTask) {
    if (!t.dueDate) return true;
    const done = t.reportedAt ?? t.completedAt;
    return !done || ymdIn(new Date(done)) <= t.dueDate;
  }
}
