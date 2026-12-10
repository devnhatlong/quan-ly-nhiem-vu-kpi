import type { ApiResponse } from "@/features/auth/types";
import type { PlanLevel, PlanSummary } from "@/features/plans/api";
import type { TaskStatus, TaskType, WorkState } from "@/features/tasks/api";
import { api, unwrapData } from "@/lib/api-client";

export type DashboardBucket =
  | "REVIEW"
  | "NOT_STARTED"
  | "ACTIVE"
  | "WAITING"
  | "CONFIRMING"
  | "OVERDUE"
  | "COMPLETED";

export type AlertTask = {
  _id: string;
  code: string | null;
  content: string;
  status: TaskStatus;
  workState: WorkState | null;
  progress: number;
  dueDate: string | null;
  daysLeft: number | null;
  handler: string;
  extensionPending: boolean;
};

export type AlertGroupKey = "overdue" | "dueSoon" | "waiting" | "pending";

export type Dashboard = {
  today: string;
  dueSoonDays: number;
  total: number;
  counts: Record<DashboardBucket, number>;
  onTime: number;
  alerts: Record<AlertGroupKey, { count: number; items: AlertTask[] }>;
  byPerson: Array<{
    id: string;
    name: string;
    total: number;
    open: number;
    overdue: number;
    completed: number;
    onTime: number;
    avgProgress: number | null;
  }>;
  byType: Array<{
    type: TaskType | null;
    total: number;
    completed: number;
    overdue: number;
    progress: number;
  }>;
  byField: Array<{
    fieldId: string | null;
    total: number;
    completed: number;
    open: number;
    overdue: number;
    progress: number;
  }>;
  plans: Array<{ level: PlanLevel; periodLabel: string; plan: PlanSummary | null }>;
};

export type DashboardFilters = {
  from?: string;
  to?: string;
  personId?: string;
  fieldId?: string;
  type?: TaskType | "";
};

export type AlertSettings = {
  thresholds: number[];
  dueToday: boolean;
  overdue: boolean;
  overdueRepeatDays: number;
  dueSoonDays: number;
  canEdit: boolean;
};

export const monitoringKeys = {
  dashboard: (f: DashboardFilters) => ["monitoring", "dashboard", f] as const,
  settings: ["monitoring", "alert-settings"] as const,
};

export function fetchDashboard(f: DashboardFilters) {
  const params = Object.fromEntries(Object.entries(f).filter(([, v]) => Boolean(v)));
  return unwrapData(api.get<ApiResponse<Dashboard>>("/monitoring/dashboard", { params }));
}

export function fetchAlertSettings() {
  return unwrapData(api.get<ApiResponse<AlertSettings>>("/monitoring/alert-settings"));
}

export function saveAlertSettings(input: Omit<AlertSettings, "canEdit">) {
  return api.put<ApiResponse<unknown>>("/monitoring/alert-settings", input).then((r) => r.data);
}
