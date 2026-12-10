import type { Metadata } from "next";

import { DossierDetailView } from "@/features/dossiers/components/dossier-detail-view";

export const metadata: Metadata = {
  title: "Chi tiết hồ sơ",
};

export default async function DossierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DossierDetailView id={id} />;
}
