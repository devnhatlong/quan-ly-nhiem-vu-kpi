import useSWR from "swr";

import type { ApiResponse } from "@/features/auth/types";
import { api, unwrapData } from "@/lib/api-client";

/** Lĩnh vực / mặt công tác (B1). */
export type Field = {
  _id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export const fieldKeys = {
  list: (all: boolean) => ["fields", all ? "all" : "active"] as const,
};

export function fetchFields(all = false) {
  return unwrapData(api.get<ApiResponse<Field[]>>("/fields", { params: all ? { all: 1 } : {} }));
}

export function createField(input: { code: string; name: string; sortOrder?: number }) {
  return api.post<ApiResponse<{ id: string }>>("/fields", input).then((r) => r.data);
}

export function updateField(id: string, input: Partial<Pick<Field, "name" | "sortOrder" | "isActive">>) {
  return api.patch<ApiResponse<{ id: string }>>(`/fields/${id}`, input).then((r) => r.data);
}

/**
 * Cả danh mục (gồm lĩnh vực đã ngừng dùng) để hiện đúng tên trên dữ liệu cũ;
 * `options` chỉ gồm lĩnh vực đang dùng - để chọn khi nhập mới.
 */
export function useFields() {
  const { data = [] } = useSWR(fieldKeys.list(true), () => fetchFields(true), {
    revalidateOnFocus: false,
  });
  const byId = new Map(data.map((f) => [f._id, f]));
  return {
    fields: data,
    active: data.filter((f) => f.isActive),
    nameOf: (id?: string | null) => (id ? (byId.get(id)?.name ?? "") : ""),
  };
}
