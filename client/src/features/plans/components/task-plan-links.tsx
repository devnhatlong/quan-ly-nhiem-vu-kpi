"use client";

import Link from "next/link";
import useSWR from "swr";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import { LEVEL_LABELS, fetchTaskPlans, planKeys } from "@/features/plans/api";

/** Nội dung kế hoạch có gắn nhiệm vụ này (C1) - ẩn khi không có. */
export function TaskPlanLinks({ taskId }: { taskId: string }) {
  const { user } = useAuth();
  const canView = userHasAnyPermission(user, [PERM.PLAN_VIEW]);
  const { data } = useSWR(canView ? planKeys.byTask(taskId) : null, () => fetchTaskPlans(taskId));
  if (!data?.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Thuộc kế hoạch</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1.5 text-sm">
          {data.map((link) => (
            <li key={`${link.planId}-${link.itemCode}`} className="flex flex-wrap items-baseline gap-x-2">
              <span className="w-12 shrink-0 text-xs text-muted-foreground">{LEVEL_LABELS[link.level]}</span>
              <Link href={`/plans/${link.planId}`} className="font-mono text-xs hover:underline">
                {link.itemCode}
              </Link>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{link.itemTitle}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
