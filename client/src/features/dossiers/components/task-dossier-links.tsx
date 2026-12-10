"use client";

import Link from "next/link";
import useSWR from "swr";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PERM } from "@/constants/permissions";
import { useAuth } from "@/features/auth/auth-provider";
import { userHasAnyPermission } from "@/features/auth/types";
import { dossierKeys, fetchTaskDossiers } from "@/features/dossiers/api";

/** Hồ sơ chuyên ngành có gắn nhiệm vụ này (D4) - ẩn khi không có. */
export function TaskDossierLinks({ taskId }: { taskId: string }) {
  const { user } = useAuth();
  const canView = userHasAnyPermission(user, [PERM.DOSSIER_VIEW]);
  const { data } = useSWR(canView ? dossierKeys.byTask(taskId) : null, () => fetchTaskDossiers(taskId));
  if (!data?.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Thuộc hồ sơ</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1.5 text-sm">
          {data.map((d) => (
            <li key={d._id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="shrink-0 text-xs text-muted-foreground">{d.kindLabel}</span>
              <Link href={`/dossiers/${d._id}`} className="font-mono text-xs hover:underline">
                {d.code}
              </Link>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{d.title}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
