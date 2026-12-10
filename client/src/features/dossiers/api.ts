import useSWR from "swr";

import type { ApiResponse } from "@/features/auth/types";
import type { TaskAttachment, TaskStatus } from "@/features/tasks/api";
import { api, unwrapData } from "@/lib/api-client";

/** Hồ sơ chuyên ngành (D4) - phân hệ 07–14 dùng chung một khung. */
export const DOSSIER_KINDS = [
  "TRAINING",
  "CONTEST",
  "SAFETY",
  "CVD50",
  "VEHICLE",
  "DEPOT",
  "RESEARCH",
  "REMEDIATION",
] as const;
export type DossierKind = (typeof DOSSIER_KINDS)[number];
export type DossierStatus = "OPEN" | "CLOSED";
export type CheckResult = "PENDING" | "PASS" | "FAIL";

export type AttrDef = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options?: string[];
  due?: boolean;
};

export type KindDef = {
  kind: DossierKind;
  short: string;
  label: string;
  fieldCode: string;
  checksLabel: string;
  attrs: AttrDef[];
};

type Person = { _id: string; name: string; position: string };

type Stats = {
  milestoneTotal: number;
  milestoneDone: number;
  progress: number | null;
  checkTotal: number;
  checkPass: number;
  checkFail: number;
  checkFailOpen: number;
  overdue: number;
  next: { what: string; dueDate: string } | null;
};

export type DossierRow = Stats & {
  _id: string;
  kind: DossierKind;
  code: string;
  title: string;
  status: DossierStatus;
  fieldId: string | null;
  owner: Person | null;
  startDate: string | null;
  endDate: string | null;
  attrs: Record<string, string>;
  taskCount: number;
};

export type Milestone = {
  _id: string;
  title: string;
  dueDate: string | null;
  note: string;
  doneAt: string | null;
  doneBy: Person | null;
};

export type Check = {
  _id: string;
  title: string;
  result: CheckResult;
  note: string;
  remedy: string;
  remedyDueDate: string | null;
  fixedDate: string | null;
};

export type DossierDetail = Stats & {
  _id: string;
  kind: DossierKind;
  code: string;
  title: string;
  description: string;
  basis: string;
  status: DossierStatus;
  conclusion: string;
  fieldId: string | null;
  owner: Person | null;
  createdBy: Person | null;
  startDate: string | null;
  endDate: string | null;
  closedAt: string | null;
  attrs: Record<string, string>;
  milestones: Milestone[];
  checks: Check[];
  attachments: TaskAttachment[];
  tasks: Array<{
    _id: string;
    code: string;
    content: string;
    status: TaskStatus;
    progress: number;
    dueDate: string | null;
    handler: Person | null;
  }>;
  deadlines: Array<{ what: string; dueDate: string; overdue: boolean }>;
  log: Array<{ at: string; actorName: string; action: string; note: string }>;
  can: { edit: boolean; close: boolean; reopen: boolean };
};

export type DossierInput = {
  title?: string;
  description?: string;
  basis?: string;
  fieldId?: string | null;
  ownerId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  attrs?: Record<string, string>;
  attachmentIds?: string[];
};

export const CHECK_RESULT_LABELS: Record<CheckResult, string> = {
  PENDING: "Chưa kiểm tra",
  PASS: "Đạt",
  FAIL: "Không đạt",
};

export const DOSSIER_LOG_LABELS: Record<string, string> = {
  CREATED: "Lập hồ sơ",
  UPDATED: "Cập nhật",
  MILESTONES: "Cập nhật mốc",
  CHECKS: "Cập nhật kiểm tra",
  CLOSED: "Đóng hồ sơ",
  REOPENED: "Mở lại",
  TASK_LINKED: "Gắn nhiệm vụ",
  TASK_UNLINKED: "Bỏ gắn nhiệm vụ",
};

export const dossierKeys = {
  kinds: ["dossiers", "kinds"] as const,
  summary: ["dossiers", "summary"] as const,
  list: (p: { kind: DossierKind; status: string; q: string }) => ["dossiers", "list", p] as const,
  detail: (id: string) => ["dossiers", "detail", id] as const,
  byTask: (taskId: string) => ["dossiers", "by-task", taskId] as const,
};

type Saved = { id: string; code?: string };

export function fetchDossierKinds() {
  return unwrapData(api.get<ApiResponse<KindDef[]>>("/dossiers/kinds"));
}

/** Danh mục phân hệ, đọc một lần. */
export function useDossierKinds() {
  const { data = [] } = useSWR(dossierKeys.kinds, fetchDossierKinds, { revalidateOnFocus: false });
  const byKind = new Map(data.map((k) => [k.kind, k]));
  return { kinds: data, defOf: (kind: DossierKind) => byKind.get(kind) };
}

export function fetchDossierSummary() {
  return unwrapData(
    api.get<ApiResponse<Array<{ kind: DossierKind; open: number; overdue: number }>>>("/dossiers/summary"),
  );
}

export function fetchDossiers(p: { kind: DossierKind; status: string; q: string }) {
  return api
    .get<ApiResponse<DossierRow[]> & { meta?: { canCreate?: boolean } }>("/dossiers", {
      params: { kind: p.kind, status: p.status || undefined, q: p.q || undefined },
    })
    .then((r) => ({ rows: r.data.data ?? [], canCreate: Boolean(r.data.meta?.canCreate) }));
}

export function fetchDossier(id: string) {
  return unwrapData(api.get<ApiResponse<DossierDetail>>(`/dossiers/${id}`));
}

export function fetchTaskDossiers(taskId: string) {
  return unwrapData(
    api.get<
      ApiResponse<Array<{ _id: string; kind: DossierKind; kindLabel: string; code: string; title: string; status: DossierStatus }>>
    >(`/dossiers/by-task/${taskId}`),
  );
}

export function createDossier(input: DossierInput & { kind: DossierKind; title: string }) {
  return api.post<ApiResponse<Saved>>("/dossiers", input).then((r) => r.data);
}

export function updateDossier(id: string, input: DossierInput) {
  return api.patch<ApiResponse<Saved>>(`/dossiers/${id}`, input).then((r) => r.data);
}

export function saveMilestones(
  id: string,
  milestones: Array<{ _id?: string; title: string; dueDate: string | null; note: string; done: boolean }>,
) {
  return api.put<ApiResponse<Saved>>(`/dossiers/${id}/milestones`, { milestones }).then((r) => r.data);
}

export function saveChecks(id: string, checks: Array<Omit<Check, "_id"> & { _id?: string }>) {
  return api.put<ApiResponse<Saved>>(`/dossiers/${id}/checks`, { checks }).then((r) => r.data);
}

export function closeDossier(id: string, conclusion: string) {
  return api.post<ApiResponse<Saved>>(`/dossiers/${id}/close`, { conclusion }).then((r) => r.data);
}

export function reopenDossier(id: string) {
  return api.post<ApiResponse<Saved>>(`/dossiers/${id}/reopen`).then((r) => r.data);
}

export function linkDossierTask(id: string, taskId: string) {
  return api.post<ApiResponse<Saved>>(`/dossiers/${id}/tasks`, { taskId }).then((r) => r.data);
}

export function unlinkDossierTask(id: string, taskId: string) {
  return api.delete<ApiResponse<Saved>>(`/dossiers/${id}/tasks/${taskId}`).then((r) => r.data);
}
