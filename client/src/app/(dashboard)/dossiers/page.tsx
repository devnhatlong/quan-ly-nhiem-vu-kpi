import type { Metadata } from "next";

import { DossiersView } from "@/features/dossiers/components/dossiers-view";

export const metadata: Metadata = {
  title: "Hồ sơ chuyên ngành",
};

export default function DossiersPage() {
  return <DossiersView />;
}
