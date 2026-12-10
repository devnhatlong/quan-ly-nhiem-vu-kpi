import type { ApiResponse } from "@/features/auth/types";
import type { TaskStatus } from "@/features/tasks/api";
import { api, unwrapData } from "@/lib/api-client";

// ------------------------------------------------------------------ kiểu

export type PlanLevel = "YEAR" | "QUARTER" | "MONTH" | "WEEK";
export type PlanStatus = "DRAFT" | "ISSUED";
export type PlanItemOrigin = "MANUAL" | "UPPER" | "INHERITED" | "CARRIED" | "TASK";
export type PlanItemState = "DONE" | "OVERDUE" | "IN_PROGRESS" | "NO_TASK";

export type PlanPeriod = { level: PlanLevel; year: number; period: number };

export type PlanSummary = {
  _id: string;
  code: string;
  title: string;
  level: PlanLevel;
  year: number;
  period: number;
  periodLabel: string;
  startDate: string;
  endDate: string;
  status: PlanStatus;
  itemCount: number;
  doneCount: number;
  overdueCount: number;
  progress: number;
};

export type PlanPerson = { _id: string; name: string; position: string };

export type PlanLogEntry = {
  at: string;
  actorId: string;
  actorName: string;
  action: string;
  note: string;
};

export type PlanItemTask = {
  _id: string;
  code: string | null;
  content: string;
  status: TaskStatus;
  progress: number;
  dueDate: string | null;
  handler: PlanPerson | null;
};

export type PlanItem = {
  _id: string;
  code: string;
  rootCode: string;
  title: string;
  output: string;
  basis: string;
  note: string;
  owner: PlanPerson | null;
  fieldId: string | null;
  dueDate: string | null;
  originalDueDate: string | null;
  weight: number;
  origin: PlanItemOrigin;
  source: { id: string; code: string } | null;
  tasks: PlanItemTask[];
  childCount: number;
  carriedTo: string | null;
  progress: number;
  state: PlanItemState;
};

type PlanRef = { id: string; code: string; title: string } | null;

export type PlanDetail = {
  plan: PlanSummary & {
    basis: string;
    createdBy: PlanPerson | null;
    issuedBy: PlanPerson | null;
    issuedAt: string | null;
    log: PlanLogEntry[];
  };
  items: PlanItem[];
  parent: PlanRef;
  previous: PlanRef;
  next: PlanRef;
  children: PlanSummary[];
  can: { manage: boolean; issue: boolean };
};

export type PlanList = {
  year: number;
  current: Record<PlanLevel, PlanPeriod>;
  plans: PlanSummary[];
};

export type SuggestionRow = {
  id: string;
  code: string | null;
  rootCode?: string;
  title: string;
  dueDate: string | null;
  originalDueDate: string | null;
  owner: string | null;
  progress: number;
  planCode?: string;
  status?: TaskStatus;
  /** Nên đưa vào (hạn trong / trước hết kỳ). */
  due: boolean;
};

export type PlanSuggestions = {
  upperPlan: { id: string; code: string } | null;
  previousPlan: { id: string; code: string } | null;
  upper: SuggestionRow[];
  carry: SuggestionRow[];
  tasks: SuggestionRow[];
};

export type PlanOwner = { id: string; name: string; role: "DEPUTY" | "ASSISTANT"; position: string };

export type TaskPlanLink = {
  planId: string;
  planCode: string;
  planTitle: string;
  level: PlanLevel;
  itemCode: string;
  itemTitle: string;
};

// ------------------------------------------------------------------ nhãn

export const LEVEL_LABELS: Record<PlanLevel, string> = {
  YEAR: "Năm",
  QUARTER: "Quý",
  MONTH: "Tháng",
  WEEK: "Tuần",
};

export const ORIGIN_LABELS: Record<PlanItemOrigin, string> = {
  MANUAL: "Lập tại kỳ",
  UPPER: "Cấp trên giao",
  INHERITED: "Kế thừa kỳ trên",
  CARRIED: "Tồn kỳ trước",
  TASK: "Nhiệm vụ phát sinh",
};

export const ITEM_STATE_LABELS: Record<PlanItemState, string> = {
  DONE: "Hoàn thành",
  OVERDUE: "Quá hạn",
  IN_PROGRESS: "Đang thực hiện",
  NO_TASK: "Chưa triển khai",
};

export const LOG_LABELS: Record<string, string> = {
  CREATED: "Tạo kế hoạch",
  UPDATED: "Sửa kế hoạch",
  ISSUED: "Ban hành",
  ITEM_ADDED: "Thêm nội dung",
  ITEM_UPDATED: "Sửa nội dung",
  ITEM_REMOVED: "Xoá nội dung",
  TASK_LINKED: "Gắn nhiệm vụ",
  TASK_UNLINKED: "Bỏ gắn nhiệm vụ",
  IMPORTED: "Kế thừa / chuyển tiếp",
};

const ROMAN = ["", "I", "II", "III", "IV"];

/** "Quý II", "Tháng 3", "Tuần 12" - nhãn ngắn trong lưới kỳ. */
export function shortPeriodLabel(level: PlanLevel, period: number) {
  switch (level) {
    case "YEAR":
      return "Cả năm";
    case "QUARTER":
      return `Quý ${ROMAN[period]}`;
    case "MONTH":
      return `Tháng ${period}`;
    default:
      return `Tuần ${period}`;
  }
}

/** Số tuần ISO của năm (52 hoặc 53). */
export function isoWeeksInYear(year: number) {
  const dec28 = new Date(Date.UTC(year, 11, 28));
  const dow = (dec28.getUTCDay() + 6) % 7;
  const thursday = new Date(dec28.getTime() + (3 - dow) * 86_400_000);
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
}

// ------------------------------------------------------------------ gọi API

export const planKeys = {
  list: (year: number) => ["plans", "list", year] as const,
  detail: (id: string) => ["plans", "detail", id] as const,
  suggestions: (id: string) => ["plans", "suggestions", id] as const,
  owners: ["plans", "owners"] as const,
  byTask: (taskId: string) => ["plans", "by-task", taskId] as const,
};

type Saved = { id: string; code?: string };

export function fetchPlans(year: number) {
  return unwrapData(api.get<ApiResponse<PlanList>>("/plans", { params: { year } }));
}

export function fetchPlan(id: string) {
  return unwrapData(api.get<ApiResponse<PlanDetail>>(`/plans/${id}`));
}

export function fetchPlanSuggestions(id: string) {
  return unwrapData(api.get<ApiResponse<PlanSuggestions>>(`/plans/${id}/suggestions`));
}

export function fetchPlanOwners() {
  return unwrapData(api.get<ApiResponse<PlanOwner[]>>("/plans/owners"));
}

export function fetchTaskPlans(taskId: string) {
  return unwrapData(api.get<ApiResponse<TaskPlanLink[]>>(`/plans/by-task/${taskId}`));
}

export function createPlan(input: PlanPeriod & { title?: string; basis?: string }) {
  return api.post<ApiResponse<Saved>>("/plans", input).then((r) => r.data);
}

export function updatePlan(id: string, input: { title?: string; basis?: string }) {
  return api.patch<ApiResponse<Saved>>(`/plans/${id}`, input).then((r) => r.data);
}

export function issuePlan(id: string) {
  return api.post<ApiResponse<Saved>>(`/plans/${id}/issue`).then((r) => r.data);
}

export type PlanItemInput = {
  title?: string;
  output?: string;
  basis?: string;
  note?: string;
  ownerId?: string | null;
  fieldId?: string | null;
  dueDate?: string | null;
  weight?: number;
  origin?: "MANUAL" | "UPPER";
};

export function addPlanItem(id: string, input: PlanItemInput) {
  return api.post<ApiResponse<Saved>>(`/plans/${id}/items`, input).then((r) => r.data);
}

export function updatePlanItem(id: string, itemId: string, input: PlanItemInput) {
  return api
    .patch<ApiResponse<Saved>>(`/plans/${id}/items/${itemId}`, input)
    .then((r) => r.data);
}

export function removePlanItem(id: string, itemId: string) {
  return api.delete<ApiResponse<Saved>>(`/plans/${id}/items/${itemId}`).then((r) => r.data);
}

export function linkPlanTask(id: string, itemId: string, taskId: string) {
  return api
    .post<ApiResponse<Saved>>(`/plans/${id}/items/${itemId}/tasks`, { taskId })
    .then((r) => r.data);
}

export function unlinkPlanTask(id: string, itemId: string, taskId: string) {
  return api
    .delete<ApiResponse<Saved>>(`/plans/${id}/items/${itemId}/tasks/${taskId}`)
    .then((r) => r.data);
}

export function importPlanItems(
  id: string,
  input: { upper: string[]; carry: string[]; tasks: string[] },
) {
  return api.post<ApiResponse<Saved>>(`/plans/${id}/import`, input).then((r) => r.data);
}
