"use client";

import { useState } from "react";
import { toast } from "sonner";

import { DatePickerInput } from "@/components/common/date-picker-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  approveExtension,
  originalDueOf,
  personName,
  rejectExtension,
  requestExtension,
  type Task,
} from "@/features/tasks/api";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd } from "@/lib/server-time";

type DialogProps = {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
};

/** Hạn hiện tại + hạn gốc (nếu đã đổi) - dòng tham chiếu đầu mỗi hộp thoại. */
function DueSummary({ task }: { task: Task }) {
  const original = originalDueOf(task);
  return (
    <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
      Hạn hiện tại:{" "}
      <span className="font-semibold tabular-nums">
        {task.dueDate ? formatYmd(task.dueDate) : "chưa có"}
      </span>
      {original && original !== task.dueDate ? (
        <span className="text-muted-foreground">
          {" "}
          · hạn gốc <span className="tabular-nums">{formatYmd(original)}</span>
          {task.extensionCount ? ` · đã gia hạn ${task.extensionCount} lần` : null}
        </span>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------ đề nghị

export function RequestExtensionDialog(props: DialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {props.open ? <RequestForm {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RequestForm({ task, onOpenChange, onDone }: DialogProps) {
  const [dueDate, setDueDate] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!dueDate) return toast.error("Vui lòng chọn hạn mới.");
    if (task.dueDate && dueDate <= task.dueDate)
      return toast.error("Hạn mới phải sau hạn hiện tại.");
    if (!reason.trim()) return toast.error("Vui lòng nêu lý do gia hạn.");
    setSaving(true);
    try {
      const res = await requestExtension(task._id, { dueDate, reason: reason.trim() });
      toast.success(res.message);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không gửi được đề nghị."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Đề nghị gia hạn {task.code}</DialogTitle>
        <DialogDescription>
          Đề nghị gửi Trưởng ban duyệt. Hạn gốc luôn được giữ lại; mỗi lần gia
          hạn được ghi vào lịch sử.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <DueSummary task={task} />
        <div className="space-y-2">
          <Label>
            Hạn mới đề nghị <span className="text-destructive">*</span>
          </Label>
          <DatePickerInput
            value={dueDate}
            onChange={setDueDate}
            min={task.dueDate ?? undefined}
            clearable={false}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ext-reason">
            Lý do <span className="text-destructive">*</span>
          </Label>
          <Textarea id="ext-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Quay lại
        </Button>
        <Button onClick={() => void submit()} disabled={saving}>
          {saving ? "Đang gửi..." : "Gửi đề nghị"}
        </Button>
      </DialogFooter>
    </>
  );
}

// ------------------------------------------------------------ Trưởng ban quyết

export function DecideExtensionDialog(
  props: DialogProps & { mode: "approve" | "reject" },
) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {props.open && props.task.extensionRequest ? <DecideForm {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function DecideForm({
  task,
  mode,
  onOpenChange,
  onDone,
}: DialogProps & { mode: "approve" | "reject" }) {
  const request = task.extensionRequest!;
  const [dueDate, setDueDate] = useState(request.dueDate);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const approve = mode === "approve";

  const submit = async () => {
    if (approve && !dueDate) return toast.error("Vui lòng chọn hạn mới.");
    if (!approve && !text.trim())
      return toast.error("Vui lòng nêu lý do không đồng ý.");
    setSaving(true);
    try {
      const res = approve
        ? await approveExtension(task._id, {
            ...(dueDate !== request.dueDate ? { dueDate } : {}),
            ...(text.trim() ? { note: text.trim() } : {}),
          })
        : await rejectExtension(task._id, text.trim());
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
        <DialogTitle>
          {approve ? "Đồng ý gia hạn" : "Không đồng ý gia hạn"} {task.code}
        </DialogTitle>
        <DialogDescription>
          {personName(request.byId)} đề nghị gia hạn đến{" "}
          <span className="font-semibold tabular-nums">{formatYmd(request.dueDate)}</span>.
          Lý do: {request.reason}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <DueSummary task={task} />
        {approve ? (
          <div className="space-y-2">
            <Label>Hạn mới (có thể đặt khác hạn đề nghị)</Label>
            <DatePickerInput value={dueDate} onChange={setDueDate} clearable={false} />
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="ext-decide">
            {approve ? "Ý kiến" : "Lý do"}
            {approve ? null : <span className="text-destructive"> *</span>}
          </Label>
          <Textarea id="ext-decide" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Quay lại
        </Button>
        <Button
          variant={approve ? "default" : "destructive"}
          onClick={() => void submit()}
          disabled={saving}
        >
          {saving ? "Đang lưu..." : approve ? "Đồng ý gia hạn" : "Không đồng ý"}
        </Button>
      </DialogFooter>
    </>
  );
}
