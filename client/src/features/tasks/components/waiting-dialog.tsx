"use client";

import { useState } from "react";
import { toast } from "sonner";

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
import { setTaskWaiting, type Task } from "@/features/tasks/api";
import { getApiErrorMessage } from "@/lib/api-client";

type DialogProps = {
  task: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
};

/** B4: chuyển nhiệm vụ sang "Chờ phối hợp" - ghi rõ đang chờ ai, việc gì. */
export function WaitingDialog(props: DialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {props.open ? <WaitingForm {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function WaitingForm({ task, onOpenChange, onDone }: DialogProps) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!note.trim()) return toast.error("Vui lòng ghi rõ đang chờ phối hợp với ai, việc gì.");
    setSaving(true);
    try {
      const res = await setTaskWaiting(task._id, note.trim());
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
        <DialogTitle>Chờ phối hợp {task.code}</DialogTitle>
        <DialogDescription>
          Nhiệm vụ tạm dừng vì phụ thuộc đơn vị/người khác. Hạn không thay đổi; cần lùi hạn thì
          đề nghị gia hạn riêng.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="waiting-note">
          Đang chờ <span className="text-destructive">*</span>
        </Label>
        <Textarea
          id="waiting-note"
          rows={3}
          placeholder="VD: Chờ Phòng Tài chính gửi số liệu quyết toán quý III"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Quay lại
        </Button>
        <Button onClick={() => void submit()} disabled={saving}>
          {saving ? "Đang lưu..." : "Chuyển sang chờ phối hợp"}
        </Button>
      </DialogFooter>
    </>
  );
}
