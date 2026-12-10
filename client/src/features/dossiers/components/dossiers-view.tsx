"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import useSWR from "swr";

import { CountBadge } from "@/components/common/count-badge";
import { SegmentedTabs } from "@/components/common/segmented-tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import {
  DOSSIER_KINDS,
  dossierKeys,
  fetchDossierSummary,
  fetchDossiers,
  useDossierKinds,
  type DossierKind,
} from "@/features/dossiers/api";
import { DossierInfoDialog, attrText } from "@/features/dossiers/components/dossier-dialogs";
import { useListPagination } from "@/hooks/use-list-pagination";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd } from "@/lib/server-time";

const STATUS_FILTERS = [
  { value: "OPEN", label: "Đang theo dõi" },
  { value: "CLOSED", label: "Đã đóng" },
  { value: "ALL", label: "Tất cả" },
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

/**
 * Hồ sơ chuyên ngành (D4): một menu, mỗi phân hệ 07–14 một tab, cùng một
 * khung hồ sơ - mốc - kiểm tra / khắc phục - minh chứng - nhiệm vụ.
 */
export function DossiersView() {
  const router = useRouter();
  const { kinds, defOf } = useDossierKinds();
  const [kind, setKind] = useState<DossierKind>("TRAINING");
  const [status, setStatus] = useState<StatusFilter>("OPEN");
  const { query, setQuery, debouncedQuery: q } = useListPagination(20);
  const [creating, setCreating] = useState(false);

  const params = { kind, status: status === "ALL" ? "" : status, q };
  const { data, error, isLoading, mutate } = useSWR(dossierKeys.list(params), () => fetchDossiers(params));
  const { data: summary, mutate: mutateSummary } = useSWR(dossierKeys.summary, fetchDossierSummary);
  const def = defOf(kind);
  const rows = data?.rows ?? [];
  // Hai thuộc tính đầu của phân hệ hiện thành cột (biển số, đối tượng...).
  const attrCols = def?.attrs.slice(0, 2) ?? [];

  const tabs = (kinds.length ? kinds.map((k) => k.kind) : [...DOSSIER_KINDS]).map((k) => {
    const s = summary?.find((x) => x.kind === k);
    return {
      value: k,
      label: (
        <span className="inline-flex items-center gap-1.5">
          {defOf(k)?.label ?? k}
          <CountBadge count={s?.open} className="ml-0" label={`${s?.open ?? 0} hồ sơ đang theo dõi`} />
        </span>
      ),
      title: s?.open
        ? `${s.open} hồ sơ đang theo dõi${s.overdue ? `, ${s.overdue} hồ sơ có hạn đã quá` : ""}`
        : undefined,
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Hồ sơ chuyên ngành</h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi từng hồ sơ: mốc và hạn (có nhắc), kết quả kiểm tra, tồn tại - khắc phục, tệp minh chứng,
            nhiệm vụ liên quan.
          </p>
        </div>
        {data?.canCreate ? (
          <Button onClick={() => setCreating(true)} disabled={!def}>
            <Plus className="size-4" /> Lập hồ sơ
          </Button>
        ) : null}
      </div>

      <SegmentedTabs items={tabs} value={kind} onChange={setKind} ariaLabel="Phân hệ" />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="bg-background pl-8" placeholder="Tìm theo mã, tên..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <SegmentedTabs items={[...STATUS_FILTERS]} value={status} onChange={setStatus} ariaLabel="Trạng thái" />
      </div>

      <Card className="py-0">
        <CardContent className="p-0">
          {error ? (
            <p className="p-8 text-center text-sm text-destructive">{getApiErrorMessage(error, "Không tải được hồ sơ.")}</p>
          ) : isLoading && !data ? (
            <Skeleton className="m-4 h-40" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Mã</TableHead>
                  <TableHead>Hồ sơ</TableHead>
                  {attrCols.map((a) => (
                    <TableHead key={a.key} className="hidden lg:table-cell">
                      {a.label}
                    </TableHead>
                  ))}
                  <TableHead className="hidden md:table-cell">Phụ trách</TableHead>
                  <TableHead className="w-36">Mốc</TableHead>
                  <TableHead className="hidden md:table-cell">Kiểm tra</TableHead>
                  <TableHead>Hạn gần nhất</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r._id} className="cursor-pointer" onClick={() => router.push(`/dossiers/${r._id}`)}>
                    <TableCell className="font-mono text-xs">{r.code}</TableCell>
                    <TableCell>
                      <div className="font-medium">{r.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.status === "CLOSED" ? "Đã đóng" : null}
                        {r.status === "CLOSED" && (r.startDate || r.endDate) ? " · " : null}
                        {r.startDate || r.endDate
                          ? `${r.startDate ? formatYmd(r.startDate) : "…"} – ${r.endDate ? formatYmd(r.endDate) : "…"}`
                          : null}
                        {r.taskCount ? ` · ${r.taskCount} nhiệm vụ` : null}
                      </div>
                    </TableCell>
                    {attrCols.map((a) => (
                      <TableCell key={a.key} className="hidden text-sm lg:table-cell">
                        {attrText(a, r.attrs[a.key]) || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                    ))}
                    <TableCell className="hidden text-sm md:table-cell">{r.owner?.name ?? <span className="text-muted-foreground">-</span>}</TableCell>
                    <TableCell>
                      {r.milestoneTotal ? (
                        <div className="space-y-1">
                          <span className="text-xs tabular-nums">
                            {r.milestoneDone}/{r.milestoneTotal}
                          </span>
                          <Progress value={r.progress ?? 0} className="h-1.5" />
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Chưa có mốc</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-xs md:table-cell">
                      {r.checkTotal ? (
                        <span className="tabular-nums">
                          {r.checkPass} đạt
                          {r.checkFail ? ` · ${r.checkFail} không đạt` : ""}
                          {r.checkFailOpen ? (
                            <span className="ml-1 inline-flex items-center gap-1">
                              · <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                              {r.checkFailOpen} chưa khắc phục
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.next ? (
                        <div>
                          <div className="tabular-nums">{formatYmd(r.next.dueDate)}</div>
                          <div className="max-w-48 truncate text-muted-foreground">{r.next.what}</div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                      {r.overdue ? (
                        <div className="mt-0.5 flex items-center gap-1">
                          <span className="size-1.5 rounded-full bg-rose-500" aria-hidden />
                          {r.overdue} hạn đã quá
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length ? (
                  <TableRow>
                    <TableCell colSpan={6 + attrCols.length} className="py-10 text-center text-sm text-muted-foreground">
                      {q ? "Không có hồ sơ phù hợp." : `Chưa có hồ sơ ${def?.label.toLowerCase() ?? ""}.`}
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <DossierInfoDialog
        key={creating ? `new-${kind}` : "closed"}
        def={def}
        dossier={null}
        canManage
        open={creating}
        onOpenChange={setCreating}
        onDone={(id) => {
          void mutate();
          void mutateSummary();
          if (id) router.push(`/dossiers/${id}`);
        }}
      />
    </div>
  );
}
