"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import useSWR from "swr";
import { toast } from "sonner";

import { DatePickerInput } from "@/components/common/date-picker-input";
import { SearchableSelect } from "@/components/common/searchable-select";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  CHECK_RESULT_LABELS,
  closeDossier,
  createDossier,
  linkDossierTask,
  saveChecks,
  saveMilestones,
  updateDossier,
  type AttrDef,
  type Check,
  type CheckResult,
  type DossierDetail,
  type KindDef,
} from "@/features/dossiers/api";
import { FieldSelect } from "@/features/fields/components/field-select";
import { fetchPlanOwners, planKeys } from "@/features/plans/api";
import { STATUS_LABELS, fetchTasks, type TaskAttachment } from "@/features/tasks/api";
import { AttachmentsField } from "@/features/tasks/components/attachments-field";
import { useListPagination } from "@/hooks/use-list-pagination";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd } from "@/lib/server-time";
import { cn } from "@/lib/utils";

type Base = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (id?: string) => void;
};

function Shell({
  open,
  onOpenChange,
  wide,
  xl,
  children,
}: Pick<Base, "open" | "onOpenChange"> & { wide?: boolean; xl?: boolean; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("max-h-[92vh] overflow-y-auto", xl ? "sm:max-w-6xl" : wide ? "sm:max-w-4xl" : "sm:max-w-2xl")}
      >
        {open ? children : null}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, required, children, className }: { label: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      <Label>
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

function Footer({ saving, onCancel, onSave, label = "Lưu" }: { saving: boolean; onCancel: () => void; onSave: () => void; label?: string }) {
  return (
    <DialogFooter>
      <Button variant="outline" onClick={onCancel} disabled={saving}>
        Huỷ
      </Button>
      <Button onClick={onSave} disabled={saving}>
        {saving ? "Đang lưu..." : label}
      </Button>
    </DialogFooter>
  );
}

/** Ô nhập một thuộc tính riêng theo kiểu khai ở server. */
export function AttrInput({ def, value, onChange }: { def: AttrDef; value: string; onChange: (v: string) => void }) {
  if (def.type === "date") return <DatePickerInput value={value} onChange={onChange} clearable />;
  if (def.type === "select")
    return (
      <Select value={value || "__none"} onValueChange={(v) => onChange(v === "__none" ? "" : v)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none">(chưa chọn)</SelectItem>
          {def.options?.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  return (
    <Input
      inputMode={def.type === "number" ? "decimal" : undefined}
      className={def.type === "number" ? "tabular-nums" : undefined}
      value={value}
      onChange={(e) => onChange(def.type === "number" ? e.target.value.replace(/[^\d.-]/g, "") : e.target.value)}
    />
  );
}

/** Giá trị thuộc tính để hiển thị (ngày → dd/mm/yyyy, số có phân tách). */
export function attrText(def: AttrDef, value?: string) {
  if (!value) return "";
  if (def.type === "date") return formatYmd(value);
  if (def.type === "number" && /^-?\d+$/.test(value)) return Number(value).toLocaleString("vi-VN");
  return value;
}

// ------------------------------------------------------------ lập / sửa hồ sơ

export function DossierInfoDialog(
  props: Base & { def: KindDef | undefined; dossier: DossierDetail | null; canManage: boolean },
) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} xl>
      {props.def ? <DossierInfoForm {...props} def={props.def} /> : <Skeleton className="h-40" />}
    </Shell>
  );
}

function DossierInfoForm({
  def,
  dossier,
  canManage,
  onOpenChange,
  onDone,
}: Base & { def: KindDef; dossier: DossierDetail | null; canManage: boolean }) {
  const { data: owners = [] } = useSWR(canManage ? planKeys.owners : null, fetchPlanOwners);
  const [title, setTitle] = useState(dossier?.title ?? "");
  const [description, setDescription] = useState(dossier?.description ?? "");
  const [basis, setBasis] = useState(dossier?.basis ?? "");
  const [ownerId, setOwnerId] = useState(dossier?.owner?._id ?? "");
  const [fieldId, setFieldId] = useState<string | null>(dossier ? (dossier.fieldId ?? "") : null);
  const [startDate, setStartDate] = useState(dossier?.startDate ?? "");
  const [endDate, setEndDate] = useState(dossier?.endDate ?? "");
  const [attrs, setAttrs] = useState<Record<string, string>>(dossier?.attrs ?? {});
  const [files, setFiles] = useState<TaskAttachment[]>(dossier?.attachments ?? []);
  const [saving, setSaving] = useState(false);

  const ownerOptions = useMemo(() => {
    const list = owners.map((o) => ({
      value: o.id,
      label: o.name,
      tag: o.role === "DEPUTY" ? { label: "Phó ban" } : o.position ? { label: o.position } : undefined,
    }));
    // Người phụ trách hiện tại có thể không còn trong danh sách (đã chuyển...).
    if (dossier?.owner && !list.some((o) => o.value === dossier.owner!._id))
      list.unshift({ value: dossier.owner._id, label: dossier.owner.name, tag: undefined });
    return [{ value: "", label: "(chưa giao)" }, ...list];
  }, [owners, dossier]);

  const submit = async () => {
    if (!title.trim()) return toast.error("Vui lòng nhập tên hồ sơ.");
    if (startDate && endDate && endDate < startDate) return toast.error("Ngày kết thúc trước ngày bắt đầu.");
    const input = {
      title: title.trim(),
      description: description.trim(),
      basis: basis.trim(),
      startDate: startDate || null,
      endDate: endDate || null,
      attrs,
      attachmentIds: files.map((f) => f.id),
      // Lập mới mà không đụng ô lĩnh vực: để server tự gắn lĩnh vực của phân hệ.
      ...(fieldId !== null ? { fieldId: fieldId || null } : {}),
      ...(canManage ? { ownerId: ownerId || null } : {}),
    };
    setSaving(true);
    try {
      const res = dossier
        ? await updateDossier(dossier._id, input)
        : await createDossier({ ...input, kind: def.kind, title: input.title });
      toast.success(res.message);
      onOpenChange(false);
      onDone(res.data?.id);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không lưu được."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{dossier ? `Sửa hồ sơ ${dossier.code}` : `Lập hồ sơ ${def.label.toLowerCase()}`}</DialogTitle>
        <DialogDescription>
          Các mốc, mục kiểm tra và nhiệm vụ liên quan thêm ở trang chi tiết sau khi lập.
        </DialogDescription>
      </DialogHeader>
      {/* Bố cục ngang để form vừa một màn hình, mở ra không phải cuộn. */}
      <div className="space-y-4">
        <Field label="Tên hồ sơ" required>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <div className={cn("grid gap-4 sm:grid-cols-2", canManage ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {canManage ? (
            <Field label="Người phụ trách">
              <SearchableSelect value={ownerId} onValueChange={setOwnerId} options={ownerOptions} placeholder="(chưa giao)" />
            </Field>
          ) : null}
          <Field label="Lĩnh vực">
            <FieldSelect
              value={fieldId ?? ""}
              onChange={setFieldId}
              emptyLabel={dossier ? undefined : "Theo phân hệ (mặc định)"}
            />
          </Field>
          <Field label="Ngày bắt đầu">
            <DatePickerInput value={startDate} onChange={setStartDate} clearable />
          </Field>
          <Field label="Ngày kết thúc">
            <DatePickerInput value={endDate} onChange={setEndDate} clearable min={startDate || undefined} />
          </Field>
        </div>

        <div className={cn("grid gap-4", def.attrs.length && "lg:grid-cols-2")}>
          {def.attrs.length ? (
            <div className="space-y-3 rounded-md border bg-muted/30 p-3">
              <p className="text-sm font-medium">Thông tin riêng - {def.label}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {def.attrs.map((a) => (
                  <Field key={a.key} label={a.due ? `${a.label} (có nhắc hạn)` : a.label}>
                    <AttrInput def={a} value={attrs[a.key] ?? ""} onChange={(v) => setAttrs({ ...attrs, [a.key]: v })} />
                  </Field>
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex flex-col gap-4">
            <Field label="Căn cứ">
              <Textarea rows={2} className="min-h-0 resize-none" placeholder="Kế hoạch, chỉ thị, kết luận..." value={basis} onChange={(e) => setBasis(e.target.value)} />
            </Field>
            <Field label="Mô tả" className="flex flex-1 flex-col">
              <Textarea rows={3} className="min-h-0 flex-1 resize-none" value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </div>
        </div>

        <Field label="Tệp minh chứng">
          <AttachmentsField value={files} onChange={setFiles} disabled={saving} />
        </Field>
      </div>
      <Footer saving={saving} onCancel={() => onOpenChange(false)} onSave={() => void submit()} label={dossier ? "Lưu" : "Lập hồ sơ"} />
    </>
  );
}

// ------------------------------------------------------------ mốc

type MsRow = { key: string; _id?: string; title: string; dueDate: string; note: string; done: boolean };

export function MilestonesDialog(props: Base & { dossier: DossierDetail }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} wide>
      <MilestonesForm {...props} />
    </Shell>
  );
}

function MilestonesForm({ dossier, onOpenChange, onDone }: Base & { dossier: DossierDetail }) {
  const [rows, setRows] = useState<MsRow[]>(() =>
    dossier.milestones.map((m) => ({
      key: m._id,
      _id: m._id,
      title: m.title,
      dueDate: m.dueDate ?? "",
      note: m.note,
      done: Boolean(m.doneAt),
    })),
  );
  const [saving, setSaving] = useState(false);
  const patch = (key: string, p: Partial<MsRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const submit = async () => {
    if (rows.some((r) => !r.title.trim())) return toast.error("Mốc nào cũng phải có tên.");
    setSaving(true);
    try {
      const res = await saveMilestones(
        dossier._id,
        rows.map((r) => ({ _id: r._id, title: r.title.trim(), dueDate: r.dueDate || null, note: r.note.trim(), done: r.done })),
      );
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
        <DialogTitle>Mốc, tiến độ - {dossier.code}</DialogTitle>
        <DialogDescription>
          Mốc chưa xong có hạn sẽ được nhắc như nhiệm vụ. Tiến độ hồ sơ = số mốc đã xong / tổng số mốc.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[auto_1fr_11rem_auto]">
            <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
              <Checkbox checked={r.done} onCheckedChange={(v) => patch(r.key, { done: v === true })} aria-label="Đã xong" />
              <span className="w-4 tabular-nums">{i + 1}</span>
            </label>
            <div className="space-y-2">
              <Input placeholder="Tên mốc" value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} />
              <Input placeholder="Ghi chú" value={r.note} onChange={(e) => patch(r.key, { note: e.target.value })} />
            </div>
            <DatePickerInput value={r.dueDate} onChange={(v) => patch(r.key, { dueDate: v })} clearable placeholder="Hạn" />
            <Button variant="ghost" size="icon" aria-label="Xoá mốc" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRows([...rows, { key: crypto.randomUUID(), title: "", dueDate: "", note: "", done: false }])}
        >
          <Plus className="size-4" /> Thêm mốc
        </Button>
      </div>
      <Footer saving={saving} onCancel={() => onOpenChange(false)} onSave={() => void submit()} />
    </>
  );
}

// ------------------------------------------------------------ kiểm tra / tồn tại

type CheckRow = Omit<Check, "_id" | "remedyDueDate" | "fixedDate"> & {
  key: string;
  _id?: string;
  remedyDueDate: string;
  fixedDate: string;
};

export function ChecksDialog(props: Base & { dossier: DossierDetail; label: string }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} wide>
      <ChecksForm {...props} />
    </Shell>
  );
}

function ChecksForm({ dossier, label, onOpenChange, onDone }: Base & { dossier: DossierDetail; label: string }) {
  const [rows, setRows] = useState<CheckRow[]>(() =>
    dossier.checks.map((c) => ({
      ...c,
      key: c._id,
      remedyDueDate: c.remedyDueDate ?? "",
      fixedDate: c.fixedDate ?? "",
    })),
  );
  const [saving, setSaving] = useState(false);
  const patch = (key: string, p: Partial<CheckRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const submit = async () => {
    if (rows.some((r) => !r.title.trim())) return toast.error("Mục nào cũng phải có nội dung.");
    const missing = rows.find((r) => r.result === "FAIL" && !r.remedy.trim() && !r.fixedDate);
    if (missing) return toast.error(`"${missing.title}": không đạt thì phải ghi biện pháp khắc phục.`);
    setSaving(true);
    try {
      const res = await saveChecks(
        dossier._id,
        rows.map((r) => ({
          _id: r._id,
          title: r.title.trim(),
          result: r.result,
          note: r.note.trim(),
          remedy: r.remedy.trim(),
          remedyDueDate: r.remedyDueDate || null,
          fixedDate: r.fixedDate || null,
        })),
      );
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
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>
          Mục &ldquo;không đạt&rdquo; phải có biện pháp khắc phục; có hạn khắc phục thì được nhắc hạn. Khắc phục xong ghi ngày.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.key} className="space-y-2 rounded-md border p-2">
            <div className="flex items-start gap-2">
              <span className="w-5 pt-2 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <Input className="flex-1" placeholder="Nội dung" value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} />
              <Select value={r.result} onValueChange={(v) => patch(r.key, { result: v as CheckResult })}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CHECK_RESULT_LABELS) as CheckResult[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {CHECK_RESULT_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" aria-label="Xoá mục" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="pl-7">
              <Input placeholder="Ghi chú / kết quả cụ thể" value={r.note} onChange={(e) => patch(r.key, { note: e.target.value })} />
            </div>
            {r.result === "FAIL" ? (
              <div className="grid gap-2 pl-7 sm:grid-cols-[1fr_10rem_10rem]">
                <Input placeholder="Biện pháp khắc phục" value={r.remedy} onChange={(e) => patch(r.key, { remedy: e.target.value })} />
                <DatePickerInput value={r.remedyDueDate} onChange={(v) => patch(r.key, { remedyDueDate: v })} clearable placeholder="Hạn khắc phục" />
                <DatePickerInput value={r.fixedDate} onChange={(v) => patch(r.key, { fixedDate: v })} clearable placeholder="Đã khắc phục ngày" />
              </div>
            ) : null}
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setRows([
              ...rows,
              { key: crypto.randomUUID(), title: "", result: "PENDING", note: "", remedy: "", remedyDueDate: "", fixedDate: "" },
            ])
          }
        >
          <Plus className="size-4" /> Thêm mục
        </Button>
      </div>
      <Footer saving={saving} onCancel={() => onOpenChange(false)} onSave={() => void submit()} />
    </>
  );
}

// ------------------------------------------------------------ đóng hồ sơ

export function CloseDossierDialog(props: Base & { dossier: DossierDetail }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange}>
      <CloseForm {...props} />
    </Shell>
  );
}

function CloseForm({ dossier, onOpenChange, onDone }: Base & { dossier: DossierDetail }) {
  const [conclusion, setConclusion] = useState(dossier.conclusion);
  const [saving, setSaving] = useState(false);
  const pending = dossier.milestoneTotal - dossier.milestoneDone;

  const submit = async () => {
    setSaving(true);
    try {
      const res = await closeDossier(dossier._id, conclusion.trim());
      toast.success(res.message);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không đóng được."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Đóng hồ sơ {dossier.code}</DialogTitle>
        <DialogDescription>
          Hồ sơ đã đóng thôi nhắc hạn và không sửa được nữa (mở lại được).
          {pending ? ` Còn ${pending} mốc chưa xong.` : ""}
          {dossier.checkFailOpen ? ` Còn ${dossier.checkFailOpen} tồn tại chưa khắc phục.` : ""}
        </DialogDescription>
      </DialogHeader>
      <Field label="Kết quả, kết luận">
        <Textarea rows={4} value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
      </Field>
      <Footer saving={saving} onCancel={() => onOpenChange(false)} onSave={() => void submit()} label="Đóng hồ sơ" />
    </>
  );
}

// ------------------------------------------------------------ gắn nhiệm vụ

export function LinkDossierTaskDialog(props: Base & { dossier: DossierDetail }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} wide>
      <LinkTaskForm {...props} />
    </Shell>
  );
}

function LinkTaskForm({ dossier, onOpenChange, onDone }: Base & { dossier: DossierDetail }) {
  const { query, setQuery, debouncedQuery: q } = useListPagination(20);
  const params = { view: "all" as const, q, page: 1, limit: 20 };
  const { data, isLoading } = useSWR(["tasks", "list", "dossier-link", params], () => fetchTasks(params));
  const [busy, setBusy] = useState<string | null>(null);
  const linked = new Set(dossier.tasks.map((t) => t._id));

  const link = async (taskId: string) => {
    setBusy(taskId);
    try {
      const res = await linkDossierTask(dossier._id, taskId);
      toast.success(res.message);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không gắn được."));
      setBusy(null);
    }
  };

  const rows = (data?.data ?? []).filter((t) => t.status !== "DRAFT" && t.status !== "CANCELLED");
  return (
    <>
      <DialogHeader>
        <DialogTitle>Gắn nhiệm vụ vào {dossier.code}</DialogTitle>
        <DialogDescription className="line-clamp-2">{dossier.title}</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Tìm theo mã, nội dung..." value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>
      <div className="max-h-[50dvh] divide-y overflow-y-auto rounded-md border">
        {isLoading && !data ? (
          <Skeleton className="m-3 h-20" />
        ) : !rows.length ? (
          <p className="p-4 text-center text-sm text-muted-foreground">Không có nhiệm vụ phù hợp.</p>
        ) : (
          rows.map((t) => (
            <div key={t._id} className="flex items-center gap-3 p-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                  <span className="font-mono">{t.code}</span>
                  <span>{STATUS_LABELS[t.status]}</span>
                  {t.dueDate ? <span>Hạn {formatYmd(t.dueDate)}</span> : null}
                  <span className="tabular-nums">{t.progress}%</span>
                </div>
                <div className="truncate text-sm">{t.content}</div>
              </div>
              <Button size="sm" variant="outline" className="bg-background" disabled={linked.has(t._id) || busy === t._id} onClick={() => void link(t._id)}>
                {linked.has(t._id) ? "Đã gắn" : "Gắn"}
              </Button>
            </div>
          ))
        )}
      </div>
    </>
  );
}
