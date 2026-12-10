"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import useSWR from "swr";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import {
  createPlan,
  fetchPlans,
  isoWeeksInYear,
  planKeys,
  shortPeriodLabel,
  type PlanLevel,
  type PlanSummary,
} from "@/features/plans/api";
import { getApiErrorMessage } from "@/lib/api-client";
import { formatYmd, serverDayjs } from "@/lib/server-time";
import { cn } from "@/lib/utils";

const SECTIONS: Array<{ level: PlanLevel; title: string }> = [
  { level: "YEAR", title: "Kế hoạch năm" },
  { level: "QUARTER", title: "Kế hoạch quý" },
  { level: "MONTH", title: "Kế hoạch tháng" },
  { level: "WEEK", title: "Kế hoạch tuần" },
];

function periodsOf(level: PlanLevel, year: number) {
  const count = level === "YEAR" ? 1 : level === "QUARTER" ? 4 : level === "MONTH" ? 12 : isoWeeksInYear(year);
  return level === "YEAR" ? [0] : Array.from({ length: count }, (_, i) => i + 1);
}

/** Kế hoạch năm → quý → tháng → tuần của Ban (C1). */
export function PlansView() {
  const router = useRouter();
  const { user } = useAuth();
  const canManage = userHasAnyPermission(user, [PERM.PLAN_MANAGE]);
  const [year, setYear] = useState(() => serverDayjs().year());
  const [creating, setCreating] = useState<string | null>(null);
  const { data, error, isLoading } = useSWR(planKeys.list(year), () => fetchPlans(year), {
    keepPreviousData: true,
  });

  const byKey = new Map((data?.plans ?? []).map((p) => [`${p.level}-${p.period}`, p]));

  const create = async (level: PlanLevel, period: number) => {
    const key = `${level}-${period}`;
    setCreating(key);
    try {
      const res = await createPlan({ level, year, period });
      toast.success(res.message);
      if (res.data?.id) router.push(`/plans/${res.data.id}`);
      else setCreating(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Không tạo được kế hoạch."));
      setCreating(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Kế hoạch</h1>
          <p className="text-sm text-muted-foreground">
            Kế hoạch năm, quý, tháng, tuần. Kỳ dưới kế thừa từ kỳ trên. Tiến độ tự tính từ các
            nhiệm vụ gắn vào.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="bg-background" aria-label="Năm trước" onClick={() => setYear((y) => y - 1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="w-20 text-center font-display text-lg font-semibold tabular-nums">{year}</span>
          <Button variant="outline" size="icon" className="bg-background" aria-label="Năm sau" onClick={() => setYear((y) => y + 1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {error ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {getApiErrorMessage(error, "Không tải được kế hoạch.")}
          </CardContent>
        </Card>
      ) : isLoading && !data ? (
        <Skeleton className="h-96" />
      ) : (
        SECTIONS.map(({ level, title }) => {
          const current = data?.current[level];
          return (
            <Card key={level}>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{title}</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className={cn(
                    "grid gap-2",
                    level === "YEAR" && "grid-cols-1 md:max-w-md",
                    level === "QUARTER" && "grid-cols-2 lg:grid-cols-4",
                    level === "MONTH" && "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
                    level === "WEEK" && "grid-cols-3 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-9",
                  )}
                >
                  {periodsOf(level, year).map((period) => {
                    const plan = byKey.get(`${level}-${period}`);
                    const isCurrent = current?.year === year && current.period === period;
                    return plan ? (
                      <PlanCell key={period} plan={plan} current={isCurrent} compact={level === "WEEK"} />
                    ) : (
                      <EmptyCell
                        key={period}
                        label={shortPeriodLabel(level, period)}
                        current={isCurrent}
                        compact={level === "WEEK"}
                        busy={creating === `${level}-${period}`}
                        onCreate={canManage ? () => void create(level, period) : undefined}
                      />
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}

function PlanCell({ plan, current, compact }: { plan: PlanSummary; current: boolean; compact: boolean }) {
  return (
    <Link
      href={`/plans/${plan._id}`}
      className={cn(
        "group block rounded-md border bg-background p-2.5 transition-colors hover:border-primary/60 hover:bg-primary/5",
        current && "ring-2 ring-primary/40",
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{shortPeriodLabel(plan.level, plan.period)}</span>
        <span className="text-xs font-semibold tabular-nums">{plan.progress}%</span>
      </div>
      <Progress value={plan.progress} className="mt-1.5 h-1.5" />
      {!compact ? (
        <div className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
          <div className="truncate">{plan.title}</div>
          <div>
            {plan.itemCount} nội dung · {plan.doneCount} xong
            {plan.overdueCount ? (
              <span className="text-rose-600 dark:text-rose-400"> · {plan.overdueCount} quá hạn</span>
            ) : null}
          </div>
          <div className="tabular-nums">
            {formatYmd(plan.startDate)} – {formatYmd(plan.endDate)}
          </div>
        </div>
      ) : (
        <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
          {plan.startDate.slice(8, 10)}/{plan.startDate.slice(5, 7)}
          {plan.overdueCount ? <span className="text-rose-600 dark:text-rose-400"> · {plan.overdueCount}!</span> : null}
        </div>
      )}
      <div className="mt-1.5">
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
            plan.status === "ISSUED"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300",
          )}
        >
          {plan.status === "ISSUED" ? "Ban hành" : "Dự thảo"}
        </span>
      </div>
    </Link>
  );
}

function EmptyCell({
  label,
  current,
  compact,
  busy,
  onCreate,
}: {
  label: string;
  current: boolean;
  compact: boolean;
  busy: boolean;
  onCreate?: () => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-md border border-dashed p-2.5 text-muted-foreground",
        compact ? "min-h-20" : "min-h-28",
        current && "ring-2 ring-primary/40",
      )}
    >
      <span className="text-sm font-medium">{label}</span>
      {onCreate ? (
        <Button size="sm" variant="ghost" className="h-7 justify-start px-1.5 text-xs" disabled={busy} onClick={onCreate}>
          <Plus className="size-3.5" />
          {busy ? "Đang tạo..." : "Lập"}
        </Button>
      ) : (
        <span className="text-xs">Chưa lập</span>
      )}
    </div>
  );
}
