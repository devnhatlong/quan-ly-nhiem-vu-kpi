"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  addPlanItem,
  fetchPlanOwners,
  fetchPlanSuggestions,
  importPlanItems,
  linkPlanTask,
  planKeys,
  updatePlan,
  updatePlanItem,
  type PlanDetail,
  type PlanItem,
  type SuggestionRow,
} from "@/features/plans/api";
import { FieldSelect } from "@/features/fields/components/field-select";
import { STATUS_LABELS, fetchTasks } from "@/features/tasks/api";
import { useListPagination } from "@/hooks/use-list-pagination";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd } from "@/lib/server-time";
import { cn } from "@/lib/utils";

type Base = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
};

function Shell({ open, onOpenChange, wide, children }: Pick<Base, "open" | "onOpenChange"> & { wide?: boolean; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[92vh] overflow-y-auto", wide ? "sm:max-w-4xl" : "sm:max-w-xl")}>
        {open ? children : null}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

// ------------------------------------------------------------ thông tin kế hoạch

export function PlanInfoDialog(props: Base & { plan: PlanDetail["plan"] }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange}>
      <PlanInfoForm {...props} />
    </Shell>
  );
}

function PlanInfoForm({ plan, onOpenChange, onDone }: Base & { plan: PlanDetail["plan"] }) {
  const [title, setTitle] = useState(plan.title);
  const [basis, setBasis] = useState(plan.basis);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (!title.trim()) return toast.error("Tên kế hoạch không được để trống.");
    setSaving(true);
    try {
      const res = await updatePlan(plan._id, { title: title.trim(), basis: basis.trim() });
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
        <DialogTitle>Sửa kế hoạch {plan.code}</DialogTitle>
        <DialogDescription>Mọi thay đổi được ghi vào lịch sử kế hoạch.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field label="Tên kế hoạch" required>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Căn cứ">
          <Textarea
            rows={4}
            placeholder="Chỉ thị, kế hoạch của cấp trên, nghị quyết..."
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
          />
        </Field>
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

// ------------------------------------------------------------ nội dung kế hoạch

type ItemDialogProps = Base & {
  planId: string;
  planRange: { start: string; end: string };
  /** Có = sửa; không = thêm mới. */
  item?: PlanItem | null;
};

export function PlanItemDialog(props: ItemDialogProps) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange}>
      <PlanItemForm {...props} />
    </Shell>
  );
}

function PlanItemForm({ planId, planRange, item, onOpenChange, onDone }: ItemDialogProps) {
  const { data: owners = [] } = useSWR(planKeys.owners, fetchPlanOwners);
  const [title, setTitle] = useState(item?.title ?? "");
  const [output, setOutput] = useState(item?.output ?? "");
  const [upper, setUpper] = useState(item?.origin === "UPPER");
  const [basis, setBasis] = useState(item?.basis ?? "");
  const [ownerId, setOwnerId] = useState(item?.owner?._id ?? "");
  const [fieldId, setFieldId] = useState(item?.fieldId ?? "");
  const [dueDate, setDueDate] = useState(item?.dueDate ?? "");
  const [weight, setWeight] = useState(String(item?.weight ?? 1));
  const [note, setNote] = useState(item?.note ?? "");
  const [saving, setSaving] = useState(false);

  const ownerOptions = useMemo(
    () => [
      { value: "", label: "(chưa giao)" },
      ...owners.map((o) => ({
        value: o.id,
        label: o.name,
        tag: o.role === "DEPUTY" ? { label: "Phó ban" } : o.position ? { label: o.position } : undefined,
      })),
    ],
    [owners],
  );

  const submit = async () => {
    if (!title.trim()) return toast.error("Vui lòng nhập nội dung.");
    if (upper && !basis.trim()) return toast.error("Nhiệm vụ cấp trên giao cần ghi căn cứ.");
    const w = Number(weight);
    if (!Number.isInteger(w) || w < 1 || w > 100) return toast.error("Trọng số là số nguyên 1–100.");
    const input = {
      title: title.trim(),
      output: output.trim(),
      basis: basis.trim(),
      note: note.trim(),
      ownerId: ownerId || null,
      fieldId: fieldId || null,
      dueDate: dueDate || null,
      weight: w,
    };
    setSaving(true);
    try {
      const res = item
        ? await updatePlanItem(planId, item._id, input)
        : await addPlanItem(planId, { ...input, origin: upper ? "UPPER" : "MANUAL" });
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
        <DialogTitle>{item ? `Sửa nội dung ${item.code}` : "Thêm nội dung kế hoạch"}</DialogTitle>
        <DialogDescription>
          Kỳ kế hoạch {formatYmd(planRange.start)} – {formatYmd(planRange.end)}.
          {item?.originalDueDate && item.originalDueDate !== item.dueDate
            ? ` Hạn gốc ${formatYmd(item.originalDueDate)} được giữ nguyên.`
            : null}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field label="Nội dung" required>
          <Textarea rows={2} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        {!item ? (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={upper} onCheckedChange={(v) => setUpper(v === true)} />
            Nhiệm vụ cấp trên giao (ghi căn cứ)
          </label>
        ) : null}
        {upper || basis ? (
          <Field label="Căn cứ" required={upper}>
            <Textarea
              rows={2}
              placeholder="Số, ngày văn bản / chỉ thị của cấp trên"
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
            />
          </Field>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Chủ trì">
            <SearchableSelect value={ownerId} onValueChange={setOwnerId} options={ownerOptions} placeholder="(chưa giao)" />
          </Field>
          <Field label="Hạn">
            <DatePickerInput value={dueDate} onChange={setDueDate} />
          </Field>
          <Field label="Lĩnh vực">
            <FieldSelect value={fieldId} onChange={setFieldId} />
          </Field>
          <Field label="Sản phẩm đầu ra">
            <Input placeholder="VD: Báo cáo, kế hoạch..." value={output} onChange={(e) => setOutput(e.target.value)} />
          </Field>
          <Field label="Trọng số (1–100)">
            <Input
              inputMode="numeric"
              className="tabular-nums"
              value={weight}
              onChange={(e) => setWeight(e.target.value.replace(/\D/g, "").slice(0, 3))}
            />
          </Field>
        </div>
        <Field label="Ghi chú">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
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

// ------------------------------------------------------------ gắn nhiệm vụ có sẵn

export function LinkTaskDialog(props: Base & { planId: string; item: PlanItem | null }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} wide>
      {props.item ? <LinkTaskForm {...props} item={props.item} /> : null}
    </Shell>
  );
}

function LinkTaskForm({ planId, item, onOpenChange, onDone }: Base & { planId: string; item: PlanItem }) {
  const { query, setQuery, debouncedQuery: q } = useListPagination(20);
  const params = { view: "all" as const, q, page: 1, limit: 20 };
  const { data, isLoading } = useSWR(["tasks", "list", "plan-link", params], () => fetchTasks(params));
  const [busy, setBusy] = useState<string | null>(null);
  const linked = new Set(item.tasks.map((t) => t._id));

  const link = async (taskId: string) => {
    setBusy(taskId);
    try {
      const res = await linkPlanTask(planId, item._id, taskId);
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
        <DialogTitle>Gắn nhiệm vụ vào {item.code}</DialogTitle>
        <DialogDescription className="line-clamp-2">{item.title}</DialogDescription>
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

// ------------------------------------------------------------ đề xuất / kế thừa

export function SuggestionsDialog(props: Base & { planId: string; planCode: string }) {
  return (
    <Shell open={props.open} onOpenChange={props.onOpenChange} wide>
      <SuggestionsForm {...props} />
    </Shell>
  );
}

function SuggestionsForm({ planId, planCode, onOpenChange, onDone }: Base & { planId: string; planCode: string }) {
  const { data, error, isLoading } = useSWR(planKeys.suggestions(planId), () => fetchPlanSuggestions(planId), {
    revalidateOnFocus: false,
  });
  // Mặc định chọn sẵn mục nên đưa vào (hạn trong / trước hết kỳ).
  const [picked, setPicked] = useState<Record<string, boolean> | null>(null);
  const [saving, setSaving] = useState(false);

  const initial = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const group of ["upper", "carry", "tasks"] as const)
      for (const row of data?.[group] ?? []) map[`${group}:${row.id}`] = row.due;
    return map;
  }, [data]);
  const selected = picked ?? initial;
  const toggle = (key: string, on: boolean) => setPicked({ ...selected, [key]: on });
  const chosen = (group: "upper" | "carry" | "tasks") =>
    (data?.[group] ?? []).filter((r) => selected[`${group}:${r.id}`]).map((r) => r.id);
  const total = chosen("upper").length + chosen("carry").length + chosen("tasks").length;

  const submit = async () => {
    if (!total) return toast.error("Chưa chọn mục nào.");
    setSaving(true);
    try {
      const res = await importPlanItems(planId, {
        upper: chosen("upper"),
        carry: chosen("carry"),
        tasks: chosen("tasks"),
      });
      toast.success(res.message);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không đưa vào được."));
    } finally {
      setSaving(false);
    }
  };

  const empty = data && !data.upper.length && !data.carry.length && !data.tasks.length;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Đề xuất nội dung cho {planCode}</DialogTitle>
        <DialogDescription>
          Đã chọn sẵn các mục có hạn trong kỳ này hoặc đã quá hạn. Mục đưa vào giữ mã gốc và hạn gốc.
        </DialogDescription>
      </DialogHeader>
      {error ? (
        <p className="text-sm text-destructive">{getApiErrorMessage(error, "Không tải được đề xuất.")}</p>
      ) : isLoading || !data ? (
        <Skeleton className="h-48" />
      ) : empty ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          Không có gì để đề xuất: kỳ trên / kỳ trước chưa lập hoặc đã đưa hết vào kỳ này, không có nhiệm vụ đến hạn chưa gắn.
        </p>
      ) : (
        <div className="max-h-[58dvh] space-y-4 overflow-y-auto pr-1">
          <Group
            title={data.upperPlan ? `Kế thừa từ kỳ trên (${data.upperPlan.code})` : "Kế thừa từ kỳ trên"}
            hint={!data.upperPlan ? "Chưa lập kế hoạch kỳ trên." : undefined}
            group="upper"
            rows={data.upper}
            selected={selected}
            onToggle={toggle}
          />
          <Group
            title={data.previousPlan ? `Việc tồn kỳ trước (${data.previousPlan.code})` : "Việc tồn kỳ trước"}
            hint={!data.previousPlan ? "Chưa lập kế hoạch kỳ trước." : undefined}
            group="carry"
            rows={data.carry}
            selected={selected}
            onToggle={toggle}
          />
          <Group
            title="Nhiệm vụ đang mở đến hạn trong kỳ (phát sinh, chưa gắn kế hoạch)"
            group="tasks"
            rows={data.tasks}
            selected={selected}
            onToggle={toggle}
          />
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          Huỷ
        </Button>
        <Button onClick={() => void submit()} disabled={saving || !total}>
          {saving ? "Đang lưu..." : `Đưa ${total} mục vào kế hoạch`}
        </Button>
      </DialogFooter>
    </>
  );
}

function Group({
  title,
  hint,
  group,
  rows,
  selected,
  onToggle,
}: {
  title: string;
  hint?: string;
  group: string;
  rows: SuggestionRow[];
  selected: Record<string, boolean>;
  onToggle: (key: string, on: boolean) => void;
}) {
  const keys = rows.map((r) => `${group}:${r.id}`);
  const all = keys.length > 0 && keys.every((k) => selected[k]);
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {title} <span className="font-normal text-muted-foreground">({rows.length})</span>
        </h3>
        {rows.length ? (
          <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => keys.forEach((k) => onToggle(k, !all))}>
            {all ? "Bỏ chọn tất cả" : "Chọn tất cả"}
          </Button>
        ) : null}
      </div>
      {!rows.length ? (
        <p className="text-xs text-muted-foreground">{hint ?? "Không có mục nào."}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {rows.map((r) => {
            const key = `${group}:${r.id}`;
            return (
              <li key={key}>
                <label className="flex cursor-pointer items-start gap-3 p-2.5 hover:bg-muted/40">
                  <Checkbox className="mt-0.5" checked={Boolean(selected[key])} onCheckedChange={(v) => onToggle(key, v === true)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                      {r.code ? <span className="font-mono">{r.code}</span> : null}
                      {r.rootCode && r.rootCode !== r.code ? <span>mã gốc {r.rootCode}</span> : null}
                      {r.owner ? <span>{r.owner}</span> : null}
                      {r.dueDate ? (
                        <span className={cn(!r.due && "opacity-70")}>
                          Hạn {formatYmd(r.dueDate)}
                          {r.originalDueDate && r.originalDueDate !== r.dueDate ? ` (gốc ${formatYmd(r.originalDueDate)})` : ""}
                        </span>
                      ) : (
                        <span>Chưa có hạn</span>
                      )}
                      <span className="tabular-nums">{r.progress}%</span>
                      {r.status ? <span>{STATUS_LABELS[r.status]}</span> : null}
                    </div>
                    <div className="text-sm">{r.title}</div>
                  </div>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
