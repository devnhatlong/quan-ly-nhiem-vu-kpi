import type { Metadata } from "next";

import { FieldsView } from "@/features/fields/components/fields-view";

export const metadata: Metadata = {
  title: "Lĩnh vực",
};

export default function FieldsPage() {
  return <FieldsView />;
}
