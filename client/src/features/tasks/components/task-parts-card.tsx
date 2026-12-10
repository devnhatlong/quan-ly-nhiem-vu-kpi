"use client";

import { useState } from "react";
import { CheckCircle2, ListChecks, Pencil, Plus, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";

import { DatePickerInput } from "@/components/common/date-picker-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  confirmTaskPart,
  saveTaskParts,
  type Task,
  type TaskCapabilities,
  type TaskPart,
  type TaskPartInput,
} from "@/features/tasks/api";
import { ProgressDialog } from "@/features/tasks/components/work-dialogs";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd } from "@/lib/server-time";
import { cn } from "@/lib/utils";

/**
 * Công việc thành phần (B3, đề cương DEMO 02): trọng số, tiến độ từng phần,
 * xác nhận. Tiến độ chung = Σ trọng số × tiến độ phần; "đã xác nhận" = Σ trọng
 * số các phần người giao / Trưởng ban đã xác nhận xong.
 */
export function TaskPartsCard({
  task,
  can,
  onChanged,
}: {
  task: Task;
  can: TaskCapabilities;
  onChanged: () => void;
}) {
  const parts = task.parts ?? [];
  const [editing, setEditing] = useState(false);
  const [progressPart, setProgressPart] = useState<TaskPart | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (!parts.length && !can.editParts) return null;

  const confirm = async (part: TaskPart, yes: boolean) => {
    setBusy(part._id);
    try {
      const res = await confirmTaskPart(task._id, part._id, yes);
      toast.success(res.message);
      onChanged();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lưu được."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Công việc thành phần</CardTitle>
        {can.editParts ? (
          <Button size="sm" variant="outline" className="bg-background" onClick={() => setEditing(true)}>
            {parts.length ? <Pencil className="size-4" /> : <Plus className="size-4" />}
            {parts.length ? "Sửa danh sách" : "Chia công việc thành phần"}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {!parts.length ? (
          <p className="text-sm text-muted-foreground">
            Chưa chia nhỏ. Chia thành các phần có trọng số thì tiến độ chung được tính tự động
            từ tiến độ từng phần.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>
                Tiến độ tổng hợp: <span className="font-semibold tabular-nums">{task.progress}%</span>
              </span>
              <span>
                Đã xác nhận:{" "}
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {task.confirmedProgress ?? 0}%
                </span>
              </span>
            </div>
            <ul className="divide-y rounded-md border">
              {parts.map((p, i) => (
                <li key={p._id} className="grid gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-medium">
                        {i + 1}. {p.title}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">trọng số {p.weight}%</span>
                      {p.confirmedById ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                          <CheckCircle2 className="size-3" />
                          Đã xác nhận
                        </span>
                      ) : null}
                    </div>
                    {p.output || p.dueDate ? (
                      <div className="text-xs text-muted-foreground">
                        {p.output ? <>Sản phẩm: {p.output}</> : null}
                        {p.output && p.dueDate ? " · " : null}
                        {p.dueDate ? <>Hạn {formatYmd(p.dueDate)}</> : null}
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <Progress value={p.progress} className="h-1.5 max-w-56" />
                      <span className="text-xs tabular-nums text-muted-foreground">{p.progress}%</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {can.partProgress ? (
                      <Button size="sm" variant="outline" className="bg-background" onClick={() => setProgressPart(p)}>
                        <TrendingUp className="size-4" />
                        Cập nhật
                      </Button>
                    ) : null}
                    {can.confirmPart && p.progress === 100 ? (
                      <Button
                        size="sm"
                        variant={p.confirmedById ? "ghost" : "default"}
                        disabled={busy === p._id}
                        onClick={() => void confirm(p, !p.confirmedById)}
                      >
                        {p.confirmedById ? "Bỏ xác nhận" : "Xác nhận xong"}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>

      <PartsEditorDialog task={task} open={editing} onOpenChange={setEditing} onDone={onChanged} />
      <ProgressDialog
        task={task}
        part={progressPart}
        open={Boolean(progressPart)}
        onOpenChange={(o) => !o && setProgressPart(null)}
        onDone={onChanged}
      />
    </Card>
  );
}

// ------------------------------------------------------------ sửa danh sách

type Row = { key: string; id?: string; title: string; weight: string; output: string; dueDate: string };

let rowSeq = 0;
const newRow = (): Row => ({ key: `new-${++rowSeq}`, title: "", weight: "", output: "", dueDate: "" });

function PartsEditorDialog({
  task,
  open,
  onOpenChange,
  onDone,
}: {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        {open ? <PartsEditor task={task} onOpenChange={onOpenChange} onDone={onDone} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PartsEditor({
  task,
  onOpenChange,
  onDone,
}: {
  task: Task;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    task.parts?.length
      ? task.parts.map((p) => ({
          key: p._id,
          id: p._id,
          title: p.title,
          weight: String(p.weight),
          output: p.output,
          dueDate: p.dueDate ?? "",
        }))
      : [newRow(), newRow()],
  );
  const [saving, setSaving] = useState(false);
  const total = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const hadParts = Boolean(task.parts?.length);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  /** Chia đều 100% cho các dòng, phần dư dồn vào các dòng đầu. */
  const splitEvenly = () => {
    if (!rows.length) return;
    const base = Math.floor(100 / rows.length);
    const extra = 100 - base * rows.length;
    setRows((rs) => rs.map((r, i) => ({ ...r, weight: String(base + (i < extra ? 1 : 0)) })));
  };

  const submit = async () => {
    const filled = rows.filter((r) => r.title.trim() || r.weight);
    if (filled.some((r) => !r.title.trim())) return toast.error("Mỗi dòng cần có tên công việc.");
    if (filled.length && total !== 100) return toast.error(`Tổng trọng số phải bằng 100% (hiện ${total}%).`);
    const parts: TaskPartInput[] = filled.map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      title: r.title.trim(),
      weight: Number(r.weight) || 0,
      ...(r.output.trim() ? { output: r.output.trim() } : {}),
      ...(r.dueDate ? { dueDate: r.dueDate } : {}),
    }));
    setSaving(true);
    try {
      const res = await saveTaskParts(task._id, parts);
      toast.success(res.message);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lưu được."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ListChecks className="size-5" />
          Công việc thành phần {task.code}
        </DialogTitle>
        <DialogDescription>
          Tổng trọng số phải bằng 100%. Tiến độ chung = Σ trọng số × tiến độ từng phần.
          {!hadParts && task.progress > 0
            ? ` Tiến độ đang nhập tay (${task.progress}%) sẽ được thay bằng tiến độ tính từ các phần.`
            : null}
          {hadParts ? " Xoá hết các dòng để bỏ chia nhỏ." : null}
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-[55dvh] space-y-2 overflow-y-auto pr-1">
        <div className="hidden grid-cols-[1fr_5rem_12rem_10rem_2.25rem] gap-2 px-1 text-xs font-medium text-muted-foreground md:grid">
          <span>Công việc *</span>
          <span>Trọng số %</span>
          <span>Sản phẩm</span>
          <span>Hạn</span>
          <span />
        </div>
        {rows.map((r) => (
          <div key={r.key} className="grid gap-2 rounded-md border p-2 md:grid-cols-[1fr_5rem_12rem_10rem_2.25rem] md:border-0 md:p-0">
            <Input
              aria-label="Tên công việc"
              placeholder="VD: Khảo sát yêu cầu"
              value={r.title}
              onChange={(e) => update(r.key, { title: e.target.value })}
            />
            <Input
              aria-label="Trọng số %"
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              className="tabular-nums"
              value={r.weight}
              onChange={(e) => update(r.key, { weight: e.target.value.replace(/\D/g, "").slice(0, 3) })}
            />
            <Input
              aria-label="Sản phẩm"
              placeholder="VD: Biên bản"
              value={r.output}
              onChange={(e) => update(r.key, { output: e.target.value })}
            />
            <DatePickerInput value={r.dueDate} onChange={(v) => update(r.key, { dueDate: v })} placeholder="Hạn" />
            <Button
              size="icon"
              variant="ghost"
              aria-label="Xoá dòng"
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="bg-background" onClick={() => setRows((rs) => [...rs, newRow()])}>
            <Plus className="size-4" />
            Thêm dòng
          </Button>
          <Button size="sm" variant="ghost" onClick={splitEvenly} disabled={!rows.length}>
            Chia đều trọng số
          </Button>
        </div>
        <span
          className={cn(
            "text-sm tabular-nums",
            total === 100 || !rows.length ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
          )}
        >
          Tổng trọng số: {total}%
        </span>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Huỷ
        </Button>
        <Button onClick={() => void submit()} disabled={saving}>
          {saving ? "Đang lưu..." : "Lưu"}
        </Button>
      </DialogFooter>
    </>
  );
}
