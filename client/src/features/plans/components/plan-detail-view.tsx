"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ClipboardPlus,
  Link2,
  ListPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Stamp,
  Trash2,
  X,
} from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { toast } from "sonner";

import { BackLink as CommonBackLink } from "@/components/common/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ITEM_STATE_LABELS,
  LEVEL_LABELS,
  LOG_LABELS,
  ORIGIN_LABELS,
  fetchPlan,
  issuePlan,
  linkPlanTask,
  planKeys,
  removePlanItem,
  unlinkPlanTask,
  type PlanItem,
  type PlanItemState,
} from "@/features/plans/api";
import {
  LinkTaskDialog,
  PlanInfoDialog,
  PlanItemDialog,
  SuggestionsDialog,
} from "@/features/plans/components/plan-dialogs";
import { useFields } from "@/features/fields/api";
import { FieldSelect } from "@/features/fields/components/field-select";
import { STATUS_LABELS } from "@/features/tasks/api";
import { AssignTaskDialog } from "@/features/tasks/components/assign-task-dialog";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd, serverDayjs } from "@/lib/server-time";
import { cn } from "@/lib/utils";

const STATE_TONE: Record<PlanItemState, string> = {
  DONE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  OVERDUE: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  IN_PROGRESS: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  NO_TASK: "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300",
};

const ORIGIN_TONE: Record<PlanItem["origin"], string> = {
  MANUAL: "text-muted-foreground",
  UPPER: "text-violet-700 dark:text-violet-300",
  INHERITED: "text-sky-700 dark:text-sky-300",
  CARRIED: "text-amber-700 dark:text-amber-300",
  TASK: "text-teal-700 dark:text-teal-300",
};

type DialogState =
  | { kind: "info" }
  | { kind: "add" }
  | { kind: "edit"; item: PlanItem }
  | { kind: "link"; item: PlanItem }
  | { kind: "assign"; item: PlanItem }
  | { kind: "suggest" }
  | null;

export function PlanDetailView({ id }: { id: string }) {
  const { user } = useAuth();
  const canAssign = userHasAnyPermission(user, [PERM.TASK_ASSIGN]);
  const { mutate: mutateAll } = useSWRConfig();
  const { data, error, isLoading, mutate } = useSWR(planKeys.detail(id), () => fetchPlan(id));
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);
  const [fieldFilter, setFieldFilter] = useState("");
  const { nameOf: fieldName } = useFields();

  const refresh = () => {
    void mutate();
    void mutateAll((key) => Array.isArray(key) && key[0] === "plans" && key[1] !== "detail");
  };

  if (error) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {getApiErrorMessage(error, "Không tải được kế hoạch.")}
          </CardContent>
        </Card>
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const { plan, items, parent, previous, next, children, can } = data;

  const run = async (action: () => Promise<{ message: string }>, fallback: string) => {
    setBusy(true);
    try {
      const res = await action();
      toast.success(res.message);
      refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const remove = (item: PlanItem) => {
    if (!window.confirm(`Xoá nội dung ${item.code}?`)) return;
    void run(() => removePlanItem(plan._id, item._id), "Không xoá được.");
  };

  return (
    <div className="space-y-4">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono text-muted-foreground">{plan.code}</span>
            <span className="rounded-md border px-1.5 py-0.5 text-xs font-medium">
              {LEVEL_LABELS[plan.level]}
            </span>
            <span
              className={cn(
                "rounded-md px-1.5 py-0.5 text-xs font-semibold",
                plan.status === "ISSUED"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300",
              )}
            >
              {plan.status === "ISSUED" ? "Đã ban hành" : "Dự thảo"}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatYmd(plan.startDate)} – {formatYmd(plan.endDate)}
            </span>
          </div>
          <h1 className="font-display text-xl font-semibold leading-snug tracking-tight md:text-2xl">{plan.title}</h1>
        </div>
        {can.manage ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="bg-background" onClick={() => setDialog({ kind: "suggest" })}>
              <ListPlus className="size-4" />
              {plan.level === "YEAR" ? "Chuyển tồn / nhiệm vụ" : "Kế thừa / đề xuất"}
            </Button>
            <Button variant="outline" className="bg-background" onClick={() => setDialog({ kind: "add" })}>
              <Plus className="size-4" />
              Thêm nội dung
            </Button>
            <Button variant="outline" className="bg-background" onClick={() => setDialog({ kind: "info" })}>
              <Pencil className="size-4" />
              Sửa
            </Button>
            {can.issue ? (
              <Button disabled={busy} onClick={() => void run(() => issuePlan(plan._id), "Không ban hành được.")}>
                <Stamp className="size-4" />
                Ban hành
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <PeriodLink plan={previous} icon={<ChevronLeft className="size-4" />} label="Kỳ trước" />
        {parent ? <PeriodLink plan={parent} icon={<ArrowUp className="size-4" />} label="Kỳ trên" /> : null}
        <PeriodLink plan={next} icon={<ChevronRight className="size-4" />} label="Kỳ sau" trailing />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardContent className="grid gap-4 pt-6 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="text-center sm:pr-6">
                <div className="font-display text-4xl font-semibold tabular-nums">{plan.progress}%</div>
                <div className="text-xs text-muted-foreground">tiến độ chung</div>
              </div>
              <div className="space-y-2 text-sm">
                <Progress value={plan.progress} className="h-2" />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                  <span>{plan.itemCount} nội dung</span>
                  <span className="text-emerald-700 dark:text-emerald-400">{plan.doneCount} hoàn thành</span>
                  {plan.overdueCount ? (
                    <span className="text-rose-600 dark:text-rose-400">{plan.overdueCount} quá hạn</span>
                  ) : null}
                </div>
                {plan.basis ? (
                  <p className="whitespace-pre-line">
                    <span className="font-medium">Căn cứ: </span>
                    {plan.basis}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Lập: {plan.createdBy?.name ?? "-"}
                  {plan.issuedBy && plan.issuedAt
                    ? ` · Ban hành: ${plan.issuedBy.name}, ${serverDayjs(plan.issuedAt).format("DD/MM/YYYY")}`
                    : null}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Nội dung kế hoạch</CardTitle>
              {items.length ? (
                <FieldSelect
                  value={fieldFilter}
                  onChange={setFieldFilter}
                  emptyLabel="Mọi lĩnh vực"
                  triggerClassName="h-8 w-52 bg-background text-sm"
                />
              ) : null}
            </CardHeader>
            <CardContent>
              {fieldFilter && !items.some((i) => i.fieldId === fieldFilter) ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Không có nội dung thuộc lĩnh vực này.
                </p>
              ) : !items.length ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Chưa có nội dung.
                  {can.manage
                    ? plan.level === "YEAR"
                      ? " Bấm “Thêm nội dung” để lập."
                      : " Bấm “Kế thừa / đề xuất” để lấy từ kỳ trên, hoặc “Thêm nội dung”."
                    : null}
                </p>
              ) : (
                <ol className="divide-y rounded-md border">
                  {items
                    .filter((i) => !fieldFilter || i.fieldId === fieldFilter)
                    .map((item) => (
                    <ItemRow
                      key={item._id}
                      item={item}
                      fieldName={fieldName(item.fieldId)}
                      manage={can.manage}
                      canAssign={canAssign}
                      busy={busy}
                      onEdit={() => setDialog({ kind: "edit", item })}
                      onLink={() => setDialog({ kind: "link", item })}
                      onAssign={() => setDialog({ kind: "assign", item })}
                      onRemove={() => remove(item)}
                      onUnlink={(taskId) =>
                        void run(() => unlinkPlanTask(plan._id, item._id, taskId), "Không bỏ gắn được.")
                      }
                    />
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          {children.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Kế hoạch kỳ dưới</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {children.map((c) => (
                  <Link
                    key={c._id}
                    href={`/plans/${c._id}`}
                    className="block rounded-md border p-2.5 hover:border-primary/60 hover:bg-primary/5"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium capitalize">{c.periodLabel}</span>
                      <span className="text-xs font-semibold tabular-nums">{c.progress}%</span>
                    </div>
                    <Progress value={c.progress} className="mt-1.5 h-1.5" />
                    <div className="mt-1 text-xs text-muted-foreground">
                      {c.itemCount} nội dung · {c.doneCount} xong
                      {c.overdueCount ? <span className="text-rose-600"> · {c.overdueCount} quá hạn</span> : null}
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Lịch sử</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="max-h-[60dvh] space-y-3 overflow-y-auto pr-1 text-sm">
                {plan.log.map((entry, i) => (
                  <li key={i} className="border-l-2 pl-3">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-medium">{LOG_LABELS[entry.action] ?? entry.action}</span>
                      <span className="text-xs text-muted-foreground">
                        {entry.actorName} · {serverDayjs(entry.at).format("HH:mm DD/MM/YYYY")}
                      </span>
                    </div>
                    {entry.note ? (
                      <p className="whitespace-pre-line text-xs text-muted-foreground">{entry.note}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>

      <PlanInfoDialog
        plan={plan}
        open={dialog?.kind === "info"}
        onOpenChange={(o) => !o && setDialog(null)}
        onDone={refresh}
      />
      <PlanItemDialog
        planId={plan._id}
        planRange={{ start: plan.startDate, end: plan.endDate }}
        item={dialog?.kind === "edit" ? dialog.item : null}
        open={dialog?.kind === "add" || dialog?.kind === "edit"}
        onOpenChange={(o) => !o && setDialog(null)}
        onDone={refresh}
      />
      <LinkTaskDialog
        planId={plan._id}
        item={dialog?.kind === "link" ? dialog.item : null}
        open={dialog?.kind === "link"}
        onOpenChange={(o) => !o && setDialog(null)}
        onDone={refresh}
      />
      <SuggestionsDialog
        planId={plan._id}
        planCode={plan.code}
        open={dialog?.kind === "suggest"}
        onOpenChange={(o) => !o && setDialog(null)}
        onDone={refresh}
      />
      <AssignTaskDialog
        open={dialog?.kind === "assign"}
        onOpenChange={(o) => !o && setDialog(null)}
        preset={
          dialog?.kind === "assign"
            ? {
                content: dialog.item.title,
                basis: [dialog.item.basis, `Kế hoạch ${plan.code}, nội dung ${dialog.item.code}`]
                  .filter(Boolean)
                  .join("\n"),
                ownerId: dialog.item.owner?._id,
                dueDate: dialog.item.dueDate ?? undefined,
                fieldId: dialog.item.fieldId ?? undefined,
                output: dialog.item.output || undefined,
              }
            : undefined
        }
        onSaved={(taskId) => {
          const item = dialog?.kind === "assign" ? dialog.item : null;
          void mutateAll((key) => Array.isArray(key) && key[0] === "tasks");
          if (item && taskId) {
            void run(() => linkPlanTask(plan._id, item._id, taskId), "Đã giao nhưng chưa gắn được vào kế hoạch.");
          }
        }}
      />
    </div>
  );
}

function ItemRow({
  item,
  fieldName,
  manage,
  canAssign,
  busy,
  onEdit,
  onLink,
  onAssign,
  onRemove,
  onUnlink,
}: {
  item: PlanItem;
  fieldName: string;
  manage: boolean;
  canAssign: boolean;
  busy: boolean;
  onEdit: () => void;
  onLink: () => void;
  onAssign: () => void;
  onRemove: () => void;
  onUnlink: (taskId: string) => void;
}) {
  const moved = item.originalDueDate && item.dueDate && item.originalDueDate !== item.dueDate;
  return (
    <li className="space-y-2 p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="font-mono text-muted-foreground">{item.code}</span>
            {item.rootCode !== item.code ? (
              <span className="text-muted-foreground">mã gốc {item.rootCode}</span>
            ) : null}
            <span className={cn("font-medium", ORIGIN_TONE[item.origin])}>
              {ORIGIN_LABELS[item.origin]}
              {item.source ? ` (${item.source.code})` : null}
            </span>
            <span className={cn("rounded px-1.5 py-0.5 font-semibold", STATE_TONE[item.state])}>
              {ITEM_STATE_LABELS[item.state]}
            </span>
            {item.carriedTo ? <span className="text-amber-700 dark:text-amber-300">→ đã chuyển sang {item.carriedTo}</span> : null}
          </div>
          <p className="text-sm font-medium">{item.title}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
            {fieldName ? <span>Lĩnh vực: {fieldName}</span> : null}
            <span>Chủ trì: {item.owner?.name ?? "(chưa giao)"}</span>
            <span>
              Hạn: {item.dueDate ? formatYmd(item.dueDate) : "-"}
              {moved ? ` (gốc ${formatYmd(item.originalDueDate!)})` : null}
            </span>
            {item.output ? <span>Sản phẩm: {item.output}</span> : null}
            <span>Trọng số {item.weight}</span>
            {item.childCount ? <span>{item.childCount} nội dung kỳ dưới</span> : null}
          </div>
          {item.basis ? <p className="text-xs text-muted-foreground">Căn cứ: {item.basis}</p> : null}
          {item.note ? <p className="text-xs italic text-muted-foreground">{item.note}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="w-28">
            <div className="text-right text-xs font-semibold tabular-nums">{item.progress}%</div>
            <Progress value={item.progress} className="mt-1 h-1.5" />
          </div>
          {manage ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Thao tác" disabled={busy}>
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canAssign ? (
                  <DropdownMenuItem onClick={onAssign}>
                    <ClipboardPlus className="size-4" />
                    Giao nhiệm vụ từ nội dung này
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={onLink}>
                  <Link2 className="size-4" />
                  Gắn nhiệm vụ có sẵn
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil className="size-4" />
                  Sửa
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onRemove}>
                  <Trash2 className="size-4" />
                  Xoá
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      {item.tasks.length ? (
        <ul className="space-y-1 rounded-md bg-muted/40 p-2">
          {item.tasks.map((t) => (
            <li key={t._id} className="flex items-center gap-2 text-xs">
              <Link href={`/tasks/${t._id}`} className="min-w-0 flex-1 truncate hover:underline">
                <span className="font-mono text-muted-foreground">{t.code}</span> {t.content}
              </Link>
              <span className="shrink-0 text-muted-foreground">{t.handler?.name}</span>
              <span className="shrink-0">{STATUS_LABELS[t.status]}</span>
              <span className="w-9 shrink-0 text-right tabular-nums">{t.progress}%</span>
              {manage ? (
                <button
                  type="button"
                  aria-label="Bỏ gắn"
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-background hover:text-destructive"
                  disabled={busy}
                  onClick={() => onUnlink(t._id)}
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function PeriodLink({
  plan,
  icon,
  label,
  trailing,
}: {
  plan: { id: string; code: string } | null;
  icon: React.ReactNode;
  label: string;
  trailing?: boolean;
}) {
  if (!plan) {
    return (
      <Button variant="ghost" size="sm" disabled>
        {!trailing ? icon : null}
        {label}: chưa lập
        {trailing ? icon : null}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm" className="bg-background">
      <Link href={`/plans/${plan.id}`}>
        {!trailing ? icon : null}
        {label} ({plan.code})
        {trailing ? icon : null}
      </Link>
    </Button>
  );
}

function BackLink() {
  return <CommonBackLink href="/plans" label="Danh sách kế hoạch" />;
}
