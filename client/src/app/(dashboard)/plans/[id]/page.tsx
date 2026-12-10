import type { Metadata } from "next";

import { PlanDetailView } from "@/features/plans/components/plan-detail-view";

export const metadata: Metadata = {
  title: "Chi tiết kế hoạch",
};

export default async function PlanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PlanDetailView id={id} />;
}
