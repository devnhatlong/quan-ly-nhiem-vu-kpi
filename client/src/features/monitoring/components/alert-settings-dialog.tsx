"use client";

import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchAlertSettings,
  monitoringKeys,
  saveAlertSettings,
  type AlertSettings,
} from "@/features/monitoring/api";
import { getApiErrorMessage } from "@/lib/api-client";

/** Ngưỡng nhắc hạn (E2, C7) - Trưởng ban sửa, người khác chỉ xem. */
export function AlertSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data } = useSWR(open ? monitoringKeys.settings : null, fetchAlertSettings);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ngưỡng cảnh báo, nhắc hạn</DialogTitle>
          <DialogDescription>
            Hệ thống tự gửi thông báo cho người xử lý chính ở từng mốc, mỗi mốc một lần. Gia hạn thì các
            mốc tính lại theo hạn mới. Quá hạn thì báo thêm cho chủ trì và người giao.
          </DialogDescription>
        </DialogHeader>
        {open && data ? (
          <SettingsForm initial={data} onClose={() => onOpenChange(false)} />
        ) : (
          <Skeleton className="h-40" />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({ initial, onClose }: { initial: AlertSettings; onClose: () => void }) {
  const { mutate } = useSWRConfig();
  const [thresholds, setThresholds] = useState(initial.thresholds.join(", "));
  const [dueToday, setDueToday] = useState(initial.dueToday);
  const [overdue, setOverdue] = useState(initial.overdue);
  const [repeat, setRepeat] = useState(String(initial.overdueRepeatDays));
  const [soon, setSoon] = useState(String(initial.dueSoonDays));
  const [saving, setSaving] = useState(false);
  const ro = !initial.canEdit;

  const submit = async () => {
    const list = thresholds
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number);
    if (list.some((n) => !Number.isInteger(n) || n < 1 || n > 60) || list.length > 5)
      return toast.error("Mốc nhắc trước hạn: tối đa 5 số nguyên 1–60, cách nhau dấu phẩy.");
    const r = Number(repeat);
    const s = Number(soon);
    if (!Number.isInteger(r) || r < 0 || r > 30) return toast.error("Nhắc lại quá hạn: 0–30 ngày.");
    if (!Number.isInteger(s) || s < 1 || s > 60) return toast.error("Cửa sổ sắp đến hạn: 1–60 ngày.");
    setSaving(true);
    try {
      const res = await saveAlertSettings({
        thresholds: list,
        dueToday,
        overdue,
        overdueRepeatDays: r,
        dueSoonDays: s,
      });
      toast.success(res.message);
      void mutate((key) => Array.isArray(key) && key[0] === "monitoring");
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lưu được."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="al-th">Nhắc trước hạn (số ngày)</Label>
          <Input id="al-th" disabled={ro} value={thresholds} onChange={(e) => setThresholds(e.target.value)} placeholder="5, 2" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox disabled={ro} checked={dueToday} onCheckedChange={(v) => setDueToday(v === true)} />
          Nhắc vào ngày đến hạn
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox disabled={ro} checked={overdue} onCheckedChange={(v) => setOverdue(v === true)} />
          Báo khi quá hạn
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="al-rp">Nhắc lại quá hạn mỗi (ngày, 0 = một lần)</Label>
            <Input id="al-rp" disabled={ro || !overdue} inputMode="numeric" value={repeat} onChange={(e) => setRepeat(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="al-sn">Tổng quan: “đến hạn trong” (ngày)</Label>
            <Input id="al-sn" disabled={ro} inputMode="numeric" value={soon} onChange={(e) => setSoon(e.target.value.replace(/\D/g, ""))} />
          </div>
        </div>
        {ro ? <p className="text-xs text-muted-foreground">Chỉ Trưởng ban chỉnh được ngưỡng.</p> : null}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Đóng
        </Button>
        {!ro ? (
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}
