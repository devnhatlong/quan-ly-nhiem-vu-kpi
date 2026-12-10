"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, FilePlus2, Plus, Search, X } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";

import { DateFilterButton } from "@/components/common/date-range-filter";
import { SearchableSelect } from "@/components/common/searchable-select";
import { SegmentedTabs } from "@/components/common/segmented-tabs";
import { TablePagination } from "@/components/common/table-pagination";
import { CountBadge } from "@/components/common/count-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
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
import { userHasAnyPermission, userHasAnyRole } from "@/features/auth/types";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  WORK_STATE_LABELS,
  type WorkState,
  fetchPickPeople,
  fetchTaskCounts,
  fetchTasks,
  handlerOf,
  isForwarded,
  personName,
  personTag,
  reviewStepText,
  taskKeys,
  type TaskListFilters,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
  type TaskView,
} from "@/features/tasks/api";
import { FieldSelect } from "@/features/fields/components/field-select";
import { AssignTaskDialog } from "@/features/tasks/components/assign-task-dialog";
import { SelfReportDialog } from "@/features/tasks/components/self-report-dialog";
import {
  OverdueTag,
  StatusBadge,
  TypeBadge,
  isOverdue,
} from "@/features/tasks/components/task-badges";
import { useListPagination } from "@/hooks/use-list-pagination";
import { getApiErrorMessage } from "@/lib/api-client";
import { emptyPaginationMeta, rowIndex } from "@/lib/pagination";
import { formatYmd } from "@/lib/server-time";
import { cn } from "@/lib/utils";

const ALL_STATUSES = "__all__";
const ALL = "__all__";
const VIEWS: TaskView[] = ["mine", "assigned", "review", "all"];
const NO_FILTERS: TaskListFilters = {
  type: "",
  fieldId: "",
  priority: "",
  personId: "",
  dueFrom: "",
  dueTo: "",
  overdue: false,
  extensionPending: false,
};

/** Nút bật / tắt một điều kiện lọc - bật thì tô màu nhấn. */
function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-8 bg-background font-normal",
        active &&
          "border-primary bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary",
      )}
    >
      {children}
    </Button>
  );
}

export function TasksView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { mutate: mutateAll } = useSWRConfig();

  const canAssign = userHasAnyPermission(user, [PERM.TASK_ASSIGN]);
  const canSelfReport = userHasAnyPermission(user, [PERM.TASK_SELF_REPORT]);
  const canReview = userHasAnyPermission(user, [PERM.TASK_REVIEW]);
  const isHead = userHasAnyRole(user, ["HEAD"]);

  const tabs: Array<{ value: TaskView; label: string }> = [
    { value: "mine", label: "Của tôi" },
    ...(canAssign ? [{ value: "assigned" as const, label: "Tôi giao" }] : []),
    ...(canReview ? [{ value: "review" as const, label: "Chờ tôi duyệt" }] : []),
    ...(canReview
      ? [{ value: "all" as const, label: isHead ? "Toàn Ban" : "Phạm vi phụ trách" }]
      : []),
  ];

  const requested = searchParams.get("view") as TaskView | null;
  const view: TaskView =
    requested && VIEWS.includes(requested) && tabs.some((t) => t.value === requested)
      ? requested
      : "mine";
  const [status, setStatus] = useState<TaskStatus | "">("");
  // Trạng thái con của "Đang thực hiện" (B4) - chọn chung trong ô trạng thái.
  const [workState, setWorkState] = useState<WorkState | "">("");
  const [filters, setFilters] = useState<TaskListFilters>(NO_FILTERS);
  const { page, setPage, limit, setLimit, query, setQuery, debouncedQuery } =
    useListPagination(20);
  const setFilter = (patch: Partial<TaskListFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const filtered = Object.entries(filters).some(([, v]) => Boolean(v));

  // Lọc theo người: chỉ Trưởng ban / Phó ban (danh sách người mình giao được).
  const { data: people } = useSWR(
    canAssign ? taskKeys.people("assign") : null,
    () => fetchPickPeople("assign"),
  );

  const params = { view, status, workState, ...filters, q: debouncedQuery, page, limit };
  const { data, error, isLoading } = useSWR(taskKeys.list(params), () => fetchTasks(params), {
    keepPreviousData: true,
  });
  const { data: counts } = useSWR(taskKeys.counts, fetchTaskCounts);

  const [assignOpen, setAssignOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const rows = data?.data ?? [];
  const meta = data?.meta ?? emptyPaginationMeta(limit);

  const setView = (next: TaskView) => {
    setPage(1);
    router.replace(`/tasks?view=${next}`, { scroll: false });
  };

  const afterSave = (id: string) => {
    void mutateAll((key) => Array.isArray(key) && key[0] === "tasks");
    if (id) router.push(`/tasks/${id}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Giao nhiệm vụ</h1>
          <p className="text-sm text-muted-foreground">
            Giao việc, tự khai việc phát sinh, theo dõi và duyệt nhiệm vụ.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSelfReport ? (
            <Button variant="outline" className="bg-background" onClick={() => setReportOpen(true)}>
              <FilePlus2 className="size-4" />
              Tự khai nhiệm vụ
            </Button>
          ) : null}
          {canAssign ? (
            <Button onClick={() => setAssignOpen(true)}>
              <Plus className="size-4" />
              Giao nhiệm vụ
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          ariaLabel="Nhóm nhiệm vụ"
          value={view}
          onChange={setView}
          items={tabs.map((t) => ({
            value: t.value,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {t.label}
                <CountBadge
                  count={counts?.[t.value]}
                  className="ml-0"
                  label={`${counts?.[t.value] ?? 0} nhiệm vụ`}
                />
              </span>
            ),
          }))}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="bg-background pl-8"
              placeholder="Tìm theo mã, nội dung, căn cứ..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            value={workState ? `IN_PROGRESS:${workState}` : status || ALL_STATUSES}
            onValueChange={(v) => {
              const [s, ws] = v.split(":");
              setStatus(s === ALL_STATUSES ? "" : (s as TaskStatus));
              setWorkState((ws as WorkState | undefined) ?? "");
              setPage(1);
            }}
          >
            <SelectTrigger className="w-48 bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STATUSES}>Mọi trạng thái</SelectItem>
              {(Object.keys(STATUS_LABELS) as TaskStatus[]).flatMap((s) => [
                <SelectItem key={s} value={s}>
                  {STATUS_LABELS[s]}
                </SelectItem>,
                ...(s === "IN_PROGRESS"
                  ? (["NOT_STARTED", "ACTIVE", "WAITING"] as WorkState[]).map((ws) => (
                      <SelectItem key={ws} value={`IN_PROGRESS:${ws}`} className="pl-6">
                        {WORK_STATE_LABELS[ws]}
                      </SelectItem>
                    ))
                  : []),
              ])}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filters.type || ALL}
          onValueChange={(v) => setFilter({ type: v === ALL ? "" : (v as TaskType) })}
        >
          <SelectTrigger className="h-8 w-36 bg-background text-sm">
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
        <FieldSelect
          value={filters.fieldId ?? ""}
          onChange={(v) => setFilter({ fieldId: v })}
          emptyLabel="Mọi lĩnh vực"
          triggerClassName="h-8 w-48 bg-background text-sm"
        />
        <Select
          value={filters.priority || ALL}
          onValueChange={(v) => setFilter({ priority: v === ALL ? "" : (v as TaskPriority) })}
        >
          <SelectTrigger className="h-8 w-40 bg-background text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Mọi mức ưu tiên</SelectItem>
            {(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => (
              <SelectItem key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canAssign ? (
          <SearchableSelect
            value={filters.personId ?? ""}
            onValueChange={(v) => setFilter({ personId: v })}
            options={[
              { value: "", label: "Mọi người" },
              ...(people ?? []).map((p) => ({
                value: p.id,
                label: p.name,
                keywords: p.username,
                tag: personTag(p),
              })),
            ]}
            placeholder="Mọi người"
            searchPlaceholder="Tìm người..."
            triggerClassName="h-8 w-56 bg-background text-sm"
            aria-label="Lọc theo người chủ trì / xử lý / phối hợp"
          />
        ) : null}
        <span className="ml-1 text-sm text-muted-foreground">Hạn</span>
        <DateFilterButton
          label="Từ ngày"
          value={filters.dueFrom ?? ""}
          onChange={(v) => setFilter({ dueFrom: v })}
          className="h-8 px-3 text-sm"
        />
        <DateFilterButton
          label="Đến ngày"
          value={filters.dueTo ?? ""}
          onChange={(v) => setFilter({ dueTo: v })}
          className="h-8 px-3 text-sm"
        />
        <ToggleChip
          active={Boolean(filters.overdue)}
          onClick={() => setFilter({ overdue: !filters.overdue })}
        >
          Quá hạn
        </ToggleChip>
        <ToggleChip
          active={Boolean(filters.extensionPending)}
          onClick={() => setFilter({ extensionPending: !filters.extensionPending })}
        >
          Chờ duyệt gia hạn
        </ToggleChip>
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => {
              setFilters(NO_FILTERS);
              setPage(1);
            }}
          >
            <X className="size-4" />
            Bỏ lọc
          </Button>
        ) : null}
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {error ? (
            <p className="py-10 text-center text-sm text-destructive">
              {getApiErrorMessage(error, "Không tải được nhiệm vụ.")}
            </p>
          ) : isLoading && !data ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 pl-4">STT</TableHead>
                  <TableHead className="w-36">Mã</TableHead>
                  <TableHead>Nội dung</TableHead>
                  <TableHead className="w-52">Chủ trì</TableHead>
                  <TableHead className="w-28">Hạn</TableHead>
                  <TableHead className="w-40">Tiến độ</TableHead>
                  <TableHead className="w-52 pr-4">Trạng thái</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!rows.length ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-36 text-center text-muted-foreground">
                      <div className="inline-flex flex-col items-center gap-2">
                        <ClipboardList className="size-8 opacity-40" />
                        <span>
                          {view === "review" ? "Không có bản nào chờ bạn duyệt." : "Chưa có nhiệm vụ nào."}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((task, index) => (
                    <TableRow
                      key={task._id}
                      className="cursor-pointer"
                      onClick={() => router.push(`/tasks/${task._id}`)}
                    >
                      <TableCell className="pl-4 align-top text-muted-foreground">
                        {rowIndex(meta.page, meta.limit, index)}
                      </TableCell>
                      <TableCell className="align-top font-mono text-xs">
                        {task.code ?? <span className="italic text-muted-foreground">(nháp)</span>}
                        {task.source === "SELF_REPORTED" ? (
                          <div className="mt-1 font-sans text-[11px] text-muted-foreground">Tự khai</div>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-0 align-top">
                        <div className="line-clamp-2 whitespace-normal font-medium">
                          {task.content || <span className="italic text-muted-foreground">(chưa có nội dung)</span>}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <TypeBadge type={task.type} />
                          {task.basis ? (
                            <span className="truncate text-xs text-muted-foreground">{task.basis}</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="truncate text-sm">{personName(task.ownerId)}</div>
                        {isForwarded(task) ? (
                          <div className="truncate text-xs text-violet-700 dark:text-violet-300">
                            → {personName(handlerOf(task))} xử lý
                          </div>
                        ) : null}
                        {task.collaboratorIds.length ? (
                          <div className="text-xs text-muted-foreground">
                            +{task.collaboratorIds.length} phối hợp
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="align-top text-sm tabular-nums">
                        {task.dueDate ? formatYmd(task.dueDate) : "-"}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex items-center gap-2">
                          <Progress
                            value={task.progress}
                            aria-label={`Tiến độ ${task.progress}%`}
                            className={cn(
                              "h-2 flex-1",
                              task.status === "COMPLETED" && "[&>*]:bg-emerald-500",
                            )}
                          />
                          <span className="w-9 shrink-0 text-right text-xs font-medium tabular-nums">
                            {task.progress}%
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="pr-4 align-top">
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={task.status} workState={task.workState} />
                          {isOverdue(task) ? <OverdueTag /> : null}
                          {task.extensionRequest ? (
                            <span className="rounded-sm border border-amber-300 bg-amber-50 px-1 text-[10px] font-semibold uppercase leading-4 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                              Chờ gia hạn
                            </span>
                          ) : null}
                        </div>
                        {task.review ? (
                          <div className="mt-1 text-[11px] text-muted-foreground">{reviewStepText(task)}</div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {meta.total ? (
        <TablePagination
          page={meta.page}
          limit={meta.limit}
          total={meta.total}
          totalPages={meta.totalPages}
          onPageChange={setPage}
          onLimitChange={(next) => {
            setLimit(next);
            setPage(1);
          }}
        />
      ) : null}

      <AssignTaskDialog open={assignOpen} onOpenChange={setAssignOpen} onSaved={afterSave} />
      <SelfReportDialog open={reportOpen} onOpenChange={setReportOpen} onSaved={afterSave} />
    </div>
  );
}
