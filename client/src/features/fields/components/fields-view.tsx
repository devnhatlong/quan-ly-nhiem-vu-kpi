"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";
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
import { createField, fetchFields, fieldKeys, updateField, type Field } from "@/features/fields/api";
import { getApiErrorMessage } from "@/lib/api-client";

/** Danh mục lĩnh vực / mặt công tác (B1). Ngừng dùng thay cho xoá để dữ liệu cũ vẫn hiện đúng tên. */
export function FieldsView() {
  const { user } = useAuth();
  const canManage = userHasAnyPermission(user, [PERM.CATALOG_MANAGE]);
  const { mutate } = useSWRConfig();
  const { data, isLoading } = useSWR(fieldKeys.list(true), () => fetchFields(true));
  const [editing, setEditing] = useState<Field | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => mutate((key) => Array.isArray(key) && key[0] === "fields");

  const toggle = async (f: Field) => {
    setBusy(f._id);
    try {
      const res = await updateField(f._id, { isActive: !f.isActive });
      toast.success(res.message);
      await refresh();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không cập nhật được."));
    } finally {
      setBusy(null);
    }
  };

  const rows = [...(data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Lĩnh vực</h1>
          <p className="text-sm text-muted-foreground">
            Danh mục mặt công tác dùng để phân loại nhiệm vụ và nội dung kế hoạch, lọc và thống kê
            trên Tổng quan.
          </p>
        </div>
        {canManage ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> Thêm lĩnh vực
          </Button>
        ) : null}
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {isLoading ? (
            <Skeleton className="m-4 h-40" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Mã</TableHead>
                  <TableHead>Tên lĩnh vực</TableHead>
                  <TableHead className="w-24 text-right">Thứ tự</TableHead>
                  <TableHead className="w-32">Đang dùng</TableHead>
                  {canManage ? <TableHead className="w-16" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((f) => (
                  <TableRow key={f._id} className={f.isActive ? undefined : "text-muted-foreground"}>
                    <TableCell className="font-mono text-xs">{f.code}</TableCell>
                    <TableCell className="font-medium">{f.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{f.sortOrder}</TableCell>
                    <TableCell>
                      <Switch
                        checked={f.isActive}
                        disabled={!canManage || busy === f._id}
                        onCheckedChange={() => void toggle(f)}
                        aria-label={f.isActive ? "Ngừng dùng" : "Dùng lại"}
                      />
                    </TableCell>
                    {canManage ? (
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => setEditing(f)} aria-label="Sửa">
                          <Pencil className="size-4" />
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
                {!rows.length ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      Chưa có lĩnh vực.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Lĩnh vực ngừng dùng không còn hiện khi chọn mới, nhưng nhiệm vụ cũ vẫn giữ và hiện đúng tên.
      </p>

      <FieldDialog
        key={editing === "new" ? "new" : (editing?._id ?? "none")}
        field={editing}
        nextOrder={rows.length ? Math.max(...rows.map((r) => r.sortOrder)) + 10 : 10}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </div>
  );
}

function FieldDialog({
  field,
  nextOrder,
  onClose,
  onSaved,
}: {
  field: Field | "new" | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const isNew = field === "new";
  const current = field && field !== "new" ? field : null;
  const [code, setCode] = useState(current?.code ?? "");
  const [name, setName] = useState(current?.name ?? "");
  const [order, setOrder] = useState(String(current?.sortOrder ?? nextOrder));
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (isNew && !/^[A-Za-z0-9_-]{1,20}$/.test(code.trim()))
      return toast.error("Mã lĩnh vực: 1–20 ký tự chữ, số, gạch.");
    if (!name.trim()) return toast.error("Tên lĩnh vực không được để trống.");
    const sortOrder = Number(order || 0);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) return toast.error("Thứ tự phải là số nguyên ≥ 0.");
    setSaving(true);
    try {
      const res = isNew
        ? await createField({ code: code.trim(), name: name.trim(), sortOrder })
        : await updateField(current!._id, { name: name.trim(), sortOrder });
      toast.success(res.message);
      await onSaved();
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lưu được."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={field !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isNew ? "Thêm lĩnh vực" : "Sửa lĩnh vực"}</DialogTitle>
          <DialogDescription>
            {isNew ? "Mã viết hoa, không đổi được sau khi tạo." : `Mã ${current?.code ?? ""} giữ nguyên.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {isNew ? (
            <div className="space-y-2">
              <Label htmlFor="fd-code">Mã</Label>
              <Input
                id="fd-code"
                value={code}
                maxLength={20}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="VD: HL"
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="fd-name">Tên lĩnh vực</Label>
            <Input id="fd-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fd-order">Thứ tự hiển thị</Label>
            <Input
              id="fd-order"
              inputMode="numeric"
              value={order}
              onChange={(e) => setOrder(e.target.value.replace(/\D/g, ""))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Huỷ
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
