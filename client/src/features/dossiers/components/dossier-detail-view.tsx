"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  ClipboardPlus,
  FolderCheck,
  FolderOpen,
  Link2,
  ListChecks,
  Milestone as MilestoneIcon,
  Pencil,
  X,
} from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { toast } from "sonner";

import { BackLink as CommonBackLink } from "@/components/common/back-link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import {
  CHECK_RESULT_LABELS,
  DOSSIER_LOG_LABELS,
  dossierKeys,
  fetchDossier,
  linkDossierTask,
  reopenDossier,
  unlinkDossierTask,
  useDossierKinds,
  type CheckResult,
} from "@/features/dossiers/api";
import {
  ChecksDialog,
  CloseDossierDialog,
  DossierInfoDialog,
  LinkDossierTaskDialog,
  MilestonesDialog,
  attrText,
} from "@/features/dossiers/components/dossier-dialogs";
import { useFields } from "@/features/fields/api";
import { STATUS_LABELS } from "@/features/tasks/api";
import { AssignTaskDialog } from "@/features/tasks/components/assign-task-dialog";
import { AttachmentList } from "@/features/tasks/components/attachments-field";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd, serverDayjs } from "@/lib/server-time";
import { cn } from "@/lib/utils";

type DialogKind = "info" | "milestones" | "checks" | "close" | "link" | "assign" | null;

const RESULT_DOT: Record<CheckResult, string> = {
  PENDING: "bg-slate-400",
  PASS: "bg-emerald-500",
  FAIL: "bg-rose-500",
};

export function DossierDetailView({ id }: { id: string }) {
  const { user } = useAuth();
  const canAssign = userHasAnyPermission(user, [PERM.TASK_ASSIGN]);
  const { mutate: mutateAll } = useSWRConfig();
  const { data: d, error, isLoading, mutate } = useSWR(dossierKeys.detail(id), () => fetchDossier(id));
  const { defOf } = useDossierKinds();
  const { nameOf: fieldName } = useFields();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    void mutate();
    void mutateAll((key) => Array.isArray(key) && key[0] === "dossiers" && key[1] !== "detail");
  };
  const close = (o: boolean) => !o && setDialog(null);

  if (error) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {getApiErrorMessage(error, "Không tải được hồ sơ.")}
          </CardContent>
        </Card>
      </div>
    );
  }
  if (isLoading || !d) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const def = defOf(d.kind);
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
  const canManage = d.can.close || d.can.reopen;

  return (
    <div className="space-y-4">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{def?.label ?? d.kind}</span>
            <span className="font-mono text-xs">{d.code}</span>
            <span className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", d.status === "OPEN" ? "bg-sky-500" : "bg-slate-400")} aria-hidden />
              {d.status === "OPEN" ? "Đang theo dõi" : `Đã đóng${d.closedAt ? ` ${serverDayjs(d.closedAt).format("DD/MM/YYYY")}` : ""}`}
            </span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{d.title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {d.can.edit ? (
            <Button variant="outline" className="bg-background" onClick={() => setDialog("info")}>
              <Pencil className="size-4" /> Sửa thông tin
            </Button>
          ) : null}
          {d.can.close ? (
            <Button variant="outline" className="bg-background" onClick={() => setDialog("close")}>
              <FolderCheck className="size-4" /> Đóng hồ sơ
            </Button>
          ) : null}
          {d.can.reopen ? (
            <Button variant="outline" className="bg-background" disabled={busy} onClick={() => void run(() => reopenDossier(d._id), "Không mở lại được.")}>
              <FolderOpen className="size-4" /> Mở lại
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {/* Mốc */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">
                Mốc, tiến độ
                {d.milestoneTotal ? (
                  <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">
                    {d.milestoneDone}/{d.milestoneTotal} · {d.progress}%
                  </span>
                ) : null}
              </CardTitle>
              {d.can.edit ? (
                <Button size="sm" variant="outline" className="bg-background" onClick={() => setDialog("milestones")}>
                  <MilestoneIcon className="size-4" /> Cập nhật mốc
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {d.milestoneTotal ? <Progress value={d.progress ?? 0} className="h-1.5" /> : null}
              {d.milestones.length ? (
                <ul className="divide-y">
                  {d.milestones.map((m) => {
                    const late = !m.doneAt && m.dueDate && m.dueDate < serverDayjs().format("YYYY-MM-DD");
                    return (
                      <li key={m._id} className="flex items-start gap-3 py-2 text-sm">
                        {m.doneAt ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Đã xong" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Chưa xong" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className={cn(m.doneAt && "text-muted-foreground")}>{m.title}</div>
                          {m.note ? <div className="text-xs text-muted-foreground">{m.note}</div> : null}
                          {m.doneAt ? (
                            <div className="text-xs text-muted-foreground">
                              Xong {serverDayjs(m.doneAt).format("DD/MM/YYYY")}
                              {m.doneBy ? ` · ${m.doneBy.name}` : ""}
                            </div>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right text-xs tabular-nums">
                          {m.dueDate ? (
                            <span className="flex items-center gap-1.5">
                              {late ? <span className="size-1.5 rounded-full bg-rose-500" aria-hidden /> : null}
                              {late ? "Quá hạn " : "Hạn "}
                              {formatYmd(m.dueDate)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Không hạn</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Chưa có mốc.</p>
              )}
            </CardContent>
          </Card>

          {/* Kiểm tra / tồn tại */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">
                {def?.checksLabel ?? "Mục kiểm tra"}
                {d.checkTotal ? (
                  <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">
                    {d.checkPass} đạt · {d.checkFail} không đạt
                    {d.checkFailOpen ? ` · ${d.checkFailOpen} chưa khắc phục` : ""}
                  </span>
                ) : null}
              </CardTitle>
              {d.can.edit ? (
                <Button size="sm" variant="outline" className="bg-background" onClick={() => setDialog("checks")}>
                  <ListChecks className="size-4" /> Cập nhật
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {d.checks.length ? (
                <ul className="divide-y">
                  {d.checks.map((c) => (
                    <li key={c._id} className="space-y-1 py-2 text-sm">
                      <div className="flex items-start gap-3">
                        <span className="min-w-0 flex-1">{c.title}</span>
                        <span className="flex shrink-0 items-center gap-1.5 text-xs">
                          <span className={cn("size-2 rounded-full", RESULT_DOT[c.result])} aria-hidden />
                          {CHECK_RESULT_LABELS[c.result]}
                        </span>
                      </div>
                      {c.note ? <div className="text-xs text-muted-foreground">{c.note}</div> : null}
                      {c.result === "FAIL" ? (
                        <div className="rounded-md bg-muted/50 px-2 py-1.5 text-xs">
                          <span className="font-medium">Khắc phục: </span>
                          {c.remedy || "-"}
                          {c.remedyDueDate ? ` · hạn ${formatYmd(c.remedyDueDate)}` : ""}
                          {" · "}
                          {c.fixedDate ? (
                            <span>đã khắc phục {formatYmd(c.fixedDate)}</span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                              chưa khắc phục
                            </span>
                          )}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Chưa có mục nào.</p>
              )}
            </CardContent>
          </Card>

          {/* Nhiệm vụ liên quan */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base">Nhiệm vụ liên quan</CardTitle>
              {d.can.edit ? (
                <div className="flex gap-2">
                  {canAssign ? (
                    <Button size="sm" variant="outline" className="bg-background" onClick={() => setDialog("assign")}>
                      <ClipboardPlus className="size-4" /> Giao nhiệm vụ
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" className="bg-background" onClick={() => setDialog("link")}>
                    <Link2 className="size-4" /> Gắn có sẵn
                  </Button>
                </div>
              ) : null}
            </CardHeader>
            <CardContent>
              {d.tasks.length ? (
                <ul className="divide-y">
                  {d.tasks.map((t) => (
                    <li key={t._id} className="flex items-center gap-3 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                          <Link href={`/tasks/${t._id}`} className="font-mono hover:underline">
                            {t.code}
                          </Link>
                          <span>{STATUS_LABELS[t.status]}</span>
                          {t.dueDate ? <span>Hạn {formatYmd(t.dueDate)}</span> : null}
                          {t.handler ? <span>{t.handler.name}</span> : null}
                        </div>
                        <Link href={`/tasks/${t._id}`} className="block truncate hover:underline">
                          {t.content}
                        </Link>
                      </div>
                      <div className="flex w-28 shrink-0 items-center gap-2">
                        <Progress value={t.progress} className="h-1.5" />
                        <span className="w-9 text-right text-xs tabular-nums">{t.progress}%</span>
                      </div>
                      {d.can.edit ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7"
                          aria-label="Bỏ gắn"
                          disabled={busy}
                          onClick={() => void run(() => unlinkDossierTask(d._id, t._id), "Không bỏ gắn được.")}
                        >
                          <X className="size-4" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Chưa gắn nhiệm vụ nào.</p>
              )}
            </CardContent>
          </Card>

          {d.conclusion ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Kết quả, kết luận</CardTitle>
              </CardHeader>
              <CardContent className="whitespace-pre-line text-sm">{d.conclusion}</CardContent>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Thông tin</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Info label="Phụ trách">{d.owner?.name}</Info>
              <Info label="Lĩnh vực">{fieldName(d.fieldId)}</Info>
              <Info label="Thời gian">
                {d.startDate || d.endDate
                  ? `${d.startDate ? formatYmd(d.startDate) : "…"} – ${d.endDate ? formatYmd(d.endDate) : "…"}`
                  : ""}
              </Info>
              {def?.attrs.map((a) => (
                <Info key={a.key} label={a.label}>
                  {attrText(a, d.attrs[a.key])}
                </Info>
              ))}
              <Info label="Người lập">{d.createdBy?.name}</Info>
              {d.basis ? <Info label="Căn cứ">{d.basis}</Info> : null}
              {d.description ? <p className="whitespace-pre-line pt-1 text-muted-foreground">{d.description}</p> : null}
            </CardContent>
          </Card>

          {d.deadlines.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Hạn cần theo dõi</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm">
                  {d.deadlines.map((x, i) => (
                    <li key={`${x.what}-${i}`} className="flex items-baseline gap-2">
                      <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs tabular-nums">
                        {x.overdue ? <span className="size-1.5 rounded-full bg-rose-500" aria-label="Quá hạn" /> : null}
                        {formatYmd(x.dueDate)}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{x.what}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tệp minh chứng</CardTitle>
            </CardHeader>
            <CardContent>
              <AttachmentList items={d.attachments} />
              {d.can.edit ? (
                <p className="mt-2 text-xs text-muted-foreground">Thêm / bỏ tệp ở &ldquo;Sửa thông tin&rdquo;.</p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Lịch sử</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="max-h-80 space-y-2 overflow-y-auto text-sm">
                {d.log.map((l, i) => (
                  <li key={i}>
                    <div className="text-xs text-muted-foreground">
                      {serverDayjs(l.at).format("DD/MM/YYYY HH:mm")} · {l.actorName}
                    </div>
                    <div>
                      <span className="font-medium">{DOSSIER_LOG_LABELS[l.action] ?? l.action}</span>
                      {l.note ? <span className="text-muted-foreground"> - {l.note}</span> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      <DossierInfoDialog
        key={dialog === "info" ? "info-open" : "info"}
        def={def}
        dossier={d}
        canManage={canManage}
        open={dialog === "info"}
        onOpenChange={close}
        onDone={refresh}
      />
      <MilestonesDialog dossier={d} open={dialog === "milestones"} onOpenChange={close} onDone={refresh} />
      <ChecksDialog
        dossier={d}
        label={def?.checksLabel ?? "Mục kiểm tra"}
        open={dialog === "checks"}
        onOpenChange={close}
        onDone={refresh}
      />
      <CloseDossierDialog dossier={d} open={dialog === "close"} onOpenChange={close} onDone={refresh} />
      <LinkDossierTaskDialog dossier={d} open={dialog === "link"} onOpenChange={close} onDone={refresh} />
      <AssignTaskDialog
        open={dialog === "assign"}
        onOpenChange={close}
        preset={
          dialog === "assign"
            ? {
                content: d.title,
                basis: [d.basis, `Hồ sơ ${def?.label.toLowerCase() ?? ""} ${d.code}`].filter(Boolean).join("\n"),
                ownerId: d.owner?._id,
                dueDate: d.endDate ?? undefined,
                fieldId: d.fieldId ?? undefined,
              }
            : undefined
        }
        onSaved={(taskId) => {
          void mutateAll((key) => Array.isArray(key) && key[0] === "tasks");
          if (taskId) void run(() => linkDossierTask(d._id, taskId), "Đã giao nhưng chưa gắn được vào hồ sơ.");
        }}
      />
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{children || <span className="text-muted-foreground">-</span>}</span>
    </div>
  );
}

function BackLink() {
  return <CommonBackLink href="/dossiers" label="Danh sách hồ sơ" />;
}
