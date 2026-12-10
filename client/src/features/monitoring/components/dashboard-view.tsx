"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, Hourglass, Inbox } from "lucide-react";
import useSWR from "swr";

import { SearchableSelect } from "@/components/common/searchable-select";
import { SegmentedTabs } from "@/components/common/segmented-tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import {
  fetchDashboard,
  monitoringKeys,
  type AlertGroupKey,
  type AlertTask,
  type DashboardBucket,
  type DashboardFilters,
} from "@/features/monitoring/api";
import { AlertSettingsDialog } from "@/features/monitoring/components/alert-settings-dialog";
import { useFields } from "@/features/fields/api";
import { FieldSelect } from "@/features/fields/components/field-select";
import { LEVEL_LABELS } from "@/features/plans/api";
import {
  STATUS_LABELS,
  TYPE_LABELS,
  fetchPickPeople,
  taskKeys,
  type TaskType,
} from "@/features/tasks/api";
import { getApiErrorMessage } from "@/lib/api-client";
import {
  currentQuarterRange,
  currentWeekRange,
  currentYearRange,
  formatYmd,
  serverDayjs,
} from "@/lib/server-time";
import { cn } from "@/lib/utils";

type PeriodKey = "all" | "week" | "month" | "quarter" | "year";

function rangeOf(period: PeriodKey): { from?: string; to?: string } {
  switch (period) {
    case "week":
      return currentWeekRange();
    case "month": {
      const now = serverDayjs();
      return {
        from: now.startOf("month").format("YYYY-MM-DD"),
        to: now.endOf("month").format("YYYY-MM-DD"),
      };
    }
    case "quarter":
      return currentQuarterRange();
    case "year":
      return currentYearRange();
    default:
      return {};
  }
}

/**
 * Nhóm chỉ tiêu loại trừ nhau, cộng lại đúng tổng: việc quá hạn chỉ nằm ở ô
 * "Quá hạn", không đếm thêm ở "Đang thực hiện". Màu chỉ ở chấm nhỏ cạnh nhãn.
 */
const TILES: Array<{ key: DashboardBucket; label: string; dot: string }> = [
  { key: "OVERDUE", label: "Quá hạn", dot: "bg-rose-500" },
  { key: "NOT_STARTED", label: "Chưa thực hiện", dot: "bg-slate-400" },
  { key: "ACTIVE", label: "Đang thực hiện", dot: "bg-sky-500" },
  { key: "WAITING", label: "Chờ phối hợp", dot: "bg-orange-400" },
  { key: "CONFIRMING", label: "Chờ xác nhận", dot: "bg-indigo-400" },
  { key: "REVIEW", label: "Chờ duyệt / trả lại", dot: "bg-amber-400" },
  { key: "COMPLETED", label: "Hoàn thành", dot: "bg-emerald-500" },
];

const ALERT_GROUPS: Array<{
  key: AlertGroupKey;
  title: (days: number) => string;
  icon: typeof AlertTriangle;
  tone: string;
}> = [
  { key: "overdue", title: () => "Quá hạn", icon: AlertTriangle, tone: "text-rose-600 dark:text-rose-400" },
  { key: "dueSoon", title: (d) => `Đến hạn trong ${d} ngày`, icon: CalendarClock, tone: "text-amber-600 dark:text-amber-400" },
  { key: "waiting", title: () => "Chờ phối hợp", icon: Hourglass, tone: "text-orange-600 dark:text-orange-400" },
  { key: "pending", title: () => "Chờ duyệt / xác nhận / gia hạn", icon: Inbox, tone: "text-indigo-600 dark:text-indigo-400" },
];

const ALL = "__all__";

/** Màn hình điều hành (E1). */
export function DashboardView() {
  const { user } = useAuth();
  const canTasks = userHasAnyPermission(user, [PERM.TASK_VIEW]);
  const canAssign = userHasAnyPermission(user, [PERM.TASK_ASSIGN]);
  const canReview = userHasAnyPermission(user, [PERM.TASK_REVIEW]);
  const [period, setPeriod] = useState<PeriodKey>("all");
  const [personId, setPersonId] = useState("");
  const [type, setType] = useState<TaskType | "">("");
  const [fieldId, setFieldId] = useState("");
  const { nameOf: fieldName } = useFields();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const filters: DashboardFilters = useMemo(
    () => ({ ...rangeOf(period), personId, type, fieldId }),
    [period, personId, type, fieldId],
  );
  const { data, error, isLoading } = useSWR(
    canTasks ? monitoringKeys.dashboard(filters) : null,
    () => fetchDashboard(filters),
    { keepPreviousData: true },
  );
  const { data: people = [] } = useSWR(canAssign ? taskKeys.people("assign") : null, () =>
    fetchPickPeople("assign"),
  );

  if (!canTasks) {
    return (
      <div className="space-y-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Tổng quan</h1>
        <p className="text-sm text-muted-foreground">
          Tài khoản này không tham gia nghiệp vụ nhiệm vụ - dùng các menu quản trị bên trái.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Tổng quan</h1>
          <p className="text-sm text-muted-foreground">
            Tình hình nhiệm vụ trong phạm vi bạn theo dõi
            {data ? ` - số liệu ngày ${formatYmd(data.today)}` : ""}.
          </p>
        </div>
        {canReview ? (
          <Button variant="outline" className="bg-background" onClick={() => setSettingsOpen(true)}>
            <BellRing className="size-4" />
            Ngưỡng cảnh báo
          </Button>
        ) : null}
      </div>

      {/* Bộ lọc: một hàng phía trên mọi số liệu. */}
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedTabs
          ariaLabel="Kỳ"
          value={period}
          onChange={setPeriod}
          items={[
            { value: "all", label: "Tất cả" },
            { value: "week", label: "Tuần này" },
            { value: "month", label: "Tháng này" },
            { value: "quarter", label: "Quý này" },
            { value: "year", label: "Năm nay" },
          ]}
        />
        <FieldSelect
          value={fieldId}
          onChange={setFieldId}
          emptyLabel="Mọi lĩnh vực"
          triggerClassName="w-52 bg-background"
        />
        <Select value={type || ALL} onValueChange={(v) => setType(v === ALL ? "" : (v as TaskType))}>
          <SelectTrigger className="w-40 bg-background">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Mọi loại</SelectItem>
            {(Object.keys(TYPE_LABELS) as TaskType[]).map((t) => (
              <SelectItem key={t} value={t}>
                {TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canAssign ? (
          <SearchableSelect
            value={personId}
            onValueChange={setPersonId}
            options={[{ value: "", label: "Mọi người" }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
            placeholder="Mọi người"
            triggerClassName="w-56 bg-background"
          />
        ) : null}
        {period !== "all" ? (
          <span className="text-xs text-muted-foreground">
            Hạn trong kỳ, cộng việc tồn từ trước kỳ còn mở.
          </span>
        ) : null}
      </div>

      {error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {getApiErrorMessage(error, "Không tải được số liệu.")}
          </CardContent>
        </Card>
      ) : !data || isLoading ? (
        <Skeleton className="h-96" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            <Tile label="Tổng nhiệm vụ" value={data.total} strong />
            {TILES.map((t) => (
              <Tile
                key={t.key}
                label={t.label}
                dot={t.dot}
                value={data.counts[t.key]}
                sub={
                  t.key === "COMPLETED" && data.counts.COMPLETED
                    ? `${data.onTime} đúng hạn`
                    : undefined
                }
              />
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
            {ALERT_GROUPS.map((g) => (
              <AlertCard
                key={g.key}
                title={g.title(data.dueSoonDays)}
                icon={g.icon}
                tone={g.tone}
                group={data.alerts[g.key]}
                groupKey={g.key}
              />
            ))}
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Bốn nhóm cảnh báo có thể giao nhau (VD vừa quá hạn vừa chờ phối hợp) nên không cộng thành tổng.
          </p>

          <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
            {data.byPerson.length ? (
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-base">Theo người xử lý chính</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Người</TableHead>
                        <TableHead className="text-right">Tổng</TableHead>
                        <TableHead className="text-right">Đang mở</TableHead>
                        <TableHead className="text-right">Quá hạn</TableHead>
                        <TableHead className="text-right">Hoàn thành</TableHead>
                        <TableHead className="text-right">Đúng hạn</TableHead>
                        <TableHead className="w-40">Tiến độ TB việc mở</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.byPerson.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{p.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.total}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.open}</TableCell>
                          <TableCell
                            className={cn(
                              "text-right tabular-nums",
                              p.overdue && "font-semibold text-rose-600 dark:text-rose-400",
                            )}
                          >
                            {p.overdue}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{p.completed}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {p.completed ? `${p.onTime}/${p.completed}` : "-"}
                          </TableCell>
                          <TableCell>
                            {p.avgProgress === null ? (
                              <span className="text-xs text-muted-foreground">-</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <Progress value={p.avgProgress} className="h-1.5" />
                                <span className="w-9 text-right text-xs tabular-nums">{p.avgProgress}%</span>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}

            <div className="min-w-0 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Kế hoạch kỳ hiện tại</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {data.plans.map((p) => (
                    <div key={p.level} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span>
                          <span className="font-medium">{LEVEL_LABELS[p.level]}</span>{" "}
                          <span className="text-xs text-muted-foreground">{p.periodLabel}</span>
                        </span>
                        {p.plan ? (
                          <Link href={`/plans/${p.plan._id}`} className="text-xs font-semibold tabular-nums hover:underline">
                            {p.plan.progress}%
                          </Link>
                        ) : (
                          <Link href="/plans" className="text-xs text-muted-foreground hover:underline">
                            chưa lập
                          </Link>
                        )}
                      </div>
                      {p.plan ? (
                        <>
                          <Progress value={p.plan.progress} className="h-1.5" />
                          <div className="text-xs text-muted-foreground">
                            {p.plan.itemCount} nội dung · {p.plan.doneCount} xong
                            {p.plan.overdueCount ? ` · ${p.plan.overdueCount} quá hạn` : ""}
                          </div>
                        </>
                      ) : null}
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Theo lĩnh vực</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  {data.byField.map((f) => (
                    <button
                      key={f.fieldId ?? "none"}
                      type="button"
                      disabled={!f.fieldId}
                      onClick={() => f.fieldId && setFieldId(fieldId === f.fieldId ? "" : f.fieldId)}
                      className={cn(
                        "block w-full space-y-1 rounded-md px-2 py-1.5 text-left enabled:hover:bg-muted/60",
                        fieldId && fieldId === f.fieldId && "bg-primary/10",
                      )}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-medium">{f.fieldId ? fieldName(f.fieldId) : "Chưa chọn lĩnh vực"}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {f.completed}/{f.total} xong
                          {f.overdue ? ` · ${f.overdue} quá hạn` : ""} · {f.progress}%
                        </span>
                      </div>
                      <Progress value={f.progress} className="h-1.5" />
                    </button>
                  ))}
                  {!data.total ? <p className="text-sm text-muted-foreground">Chưa có nhiệm vụ.</p> : null}
                  {data.byField.some((f) => f.fieldId) ? (
                    <p className="px-2 pt-1 text-xs text-muted-foreground">Bấm một lĩnh vực để lọc cả trang.</p>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Theo loại nhiệm vụ</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {data.byType
                    .filter((t) => t.total)
                    .map((t) => (
                      <div key={t.type ?? "none"} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="font-medium">{t.type ? TYPE_LABELS[t.type] : "Chưa phân loại"}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {t.completed}/{t.total} xong
                            {t.overdue ? ` · ${t.overdue} quá hạn` : ""} · {t.progress}%
                          </span>
                        </div>
                        <Progress value={t.progress} className="h-1.5" />
                      </div>
                    ))}
                  {!data.total ? <p className="text-sm text-muted-foreground">Chưa có nhiệm vụ.</p> : null}
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}

      <AlertSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

function Tile({
  label,
  value,
  dot,
  sub,
  strong,
}: {
  label: string;
  value: number;
  dot?: string;
  sub?: string;
  strong?: boolean;
}) {
  return (
    <Card className={cn("gap-0 py-3", strong && "bg-muted/40")}>
      <CardContent className="space-y-1 px-3">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {dot ? <span className={cn("size-2 shrink-0 rounded-full", dot)} aria-hidden /> : null}
          <span className="truncate">{label}</span>
        </div>
        <div className="font-display text-2xl font-semibold tabular-nums">{value}</div>
        {sub ? <div className="text-[11px] text-muted-foreground">{sub}</div> : null}
      </CardContent>
    </Card>
  );
}

function dueText(t: AlertTask) {
  if (t.daysLeft === null) return "";
  if (t.daysLeft < 0) return `trễ ${-t.daysLeft} ngày`;
  if (t.daysLeft === 0) return "hôm nay";
  return `còn ${t.daysLeft} ngày`;
}

function AlertCard({
  title,
  icon: Icon,
  tone,
  group,
  groupKey,
}: {
  title: string;
  icon: typeof AlertTriangle;
  tone: string;
  group: { count: number; items: AlertTask[] };
  groupKey: AlertGroupKey;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Icon className={cn("size-4", tone)} />
          {title}
        </CardTitle>
        <span className="font-display text-xl font-semibold tabular-nums">{group.count}</span>
      </CardHeader>
      <CardContent>
        {!group.items.length ? (
          <p className="text-xs text-muted-foreground">Không có.</p>
        ) : (
          <ul className="space-y-1.5">
            {group.items.map((t) => (
              <li key={t._id} className="text-xs">
                <Link href={`/tasks/${t._id}`} className="block rounded px-1 py-0.5 hover:bg-muted/60">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-muted-foreground">{t.code}</span>
                    <span
                      className={cn(
                        "shrink-0 tabular-nums",
                        t.daysLeft !== null && t.daysLeft < 0 && "font-semibold text-rose-600 dark:text-rose-400",
                      )}
                    >
                      {t.dueDate ? `${formatYmd(t.dueDate)} · ${dueText(t)}` : ""}
                    </span>
                  </div>
                  <div className="truncate text-sm text-foreground">{t.content}</div>
                  <div className="text-muted-foreground">
                    {t.handler}
                    {groupKey === "pending"
                      ? ` · ${t.extensionPending ? "Đề nghị gia hạn" : STATUS_LABELS[t.status]}`
                      : ` · ${t.progress}%`}
                  </div>
                </Link>
              </li>
            ))}
            {group.count > group.items.length ? (
              <li className="px-1 text-xs text-muted-foreground">và {group.count - group.items.length} việc khác…</li>
            ) : null}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
