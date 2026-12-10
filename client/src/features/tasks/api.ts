import type { ApiResponse, PaginatedResult } from "@/features/auth/types";
import type { Attachment } from "@/features/uploads/api";
import { api, unwrapData, unwrapPaginated } from "@/lib/api-client";

// ------------------------------------------------------------------ kiểu

export type TaskSource = "ASSIGNED" | "SELF_REPORTED";
export type TaskStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "RETURNED"
  | "IN_PROGRESS"
  | "PENDING_CONFIRMATION"
  | "COMPLETED"
  | "CANCELLED";
/** Tình trạng con khi Đang thực hiện (B4). */
export type WorkState = "NOT_STARTED" | "ACTIVE" | "WAITING";
export type TaskType = "REGULAR" | "UNEXPECTED" | "KEY";

export type TaskPart = {
  _id: string;
  title: string;
  /** % trên tổng 100. */
  weight: number;
  progress: number;
  output: string;
  dueDate: string | null;
  confirmedById: string | null;
  confirmedAt: string | null;
};
export type TaskPriority = "NORMAL" | "HIGH" | "VERY_HIGH";
export type TaskEvaluation =
  "EXCELLENT" | "GOOD" | "COMPLETED" | "NOT_COMPLETED";
export type TaskView = "mine" | "assigned" | "review" | "all";
export type ReturnTarget = "PREVIOUS" | "START";

export type TaskPerson = {
  _id: string;
  username: string;
  fullName?: string;
  rank?: string;
  position?: string;
  roleAssignments?: Array<{ roleCode?: string }>;
};

const ROLE_TAG: Record<string, { label: string; className: string }> = {
  HEAD: {
    label: "Trưởng ban",
    className:
      "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  },
  DEPUTY: {
    label: "Phó ban",
    className: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  },
  ASSISTANT: {
    label: "Trợ lý",
    className:
      "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  },
};

/** Nhãn chức vụ của người trong nhiệm vụ: màu theo vai trò, chữ theo chức vụ hồ sơ. */
export function rolePersonTag(
  p: TaskPerson,
): { label: string; className: string } | null {
  const codes = (p.roleAssignments ?? []).map((r) => r.roleCode);
  const code = (["HEAD", "DEPUTY", "ASSISTANT"] as const).find((c) =>
    codes.includes(c),
  );
  if (!code)
    return p.position?.trim()
      ? {
          label: p.position.trim(),
          className: "bg-muted text-muted-foreground",
        }
      : null;
  return {
    label: p.position?.trim() || ROLE_TAG[code].label,
    className: ROLE_TAG[code].className,
  };
}

export type TaskAttachment = Attachment & { classification?: string | null };

export type Task = {
  _id: string;
  code?: string;
  source: TaskSource;
  content: string;
  basis: string;
  /** Lĩnh vực (B1) - id trong danh mục `/fields`. */
  fieldId?: string | null;
  /** Sản phẩm đầu ra (B1). */
  output?: string;
  type: TaskType | null;
  priority: TaskPriority | null;
  createdById: TaskPerson;
  assignerId: TaskPerson | null;
  ownerId: TaskPerson;
  /** Người xử lý chính hiện tại; null (dữ liệu cũ) = chủ trì. */
  handlerId: TaskPerson | null;
  /** Phó ban chủ trì đã chuyển tiếp cho người xử lý chính. */
  forwardedById: TaskPerson | null;
  collaboratorIds: TaskPerson[];
  /** Người phối hợp đã xong phần việc của mình (không đóng nhiệm vụ). */
  collaboratorDone?: Array<{ userId: string; at: string; note: string }>;
  startDate: string | null;
  /** Hạn hiện hành (đã tính gia hạn). */
  dueDate: string | null;
  /** Hạn gốc lúc giao; null (dữ liệu cũ) = chưa đổi, bằng dueDate. */
  originalDueDate?: string | null;
  /** Số lần hạn bị lùi. */
  extensionCount?: number;
  /** Đề nghị gia hạn đang chờ Trưởng ban. */
  extensionRequest?: {
    dueDate: string;
    reason: string;
    byId: TaskPerson;
    at: string;
  } | null;
  assignedAt: string | null;
  /** Có công việc thành phần thì server tự tính. */
  progress: number;
  parts?: TaskPart[];
  /** Σ trọng số các phần đã được xác nhận (server tính). */
  confirmedProgress?: number;
  status: TaskStatus;
  /** Chỉ có khi Đang thực hiện (server suy cho dữ liệu cũ). */
  workState?: WorkState | null;
  waiting?: { note: string; byId: string; since: string } | null;
  /** Cờ quá hạn server tính theo ngày nghiệp vụ. */
  overdue?: boolean;
  reportedDone: boolean;
  result: string;
  attachments: TaskAttachment[];
  resultAttachments?: TaskAttachment[];
  reportedAt?: string | null;
  review: {
    kind: "SUBMISSION" | "COMPLETION";
    stage: "DEPUTY" | "HEAD";
    deputyId: TaskPerson | null;
    since: string;
  } | null;
  proposal: {
    type: TaskType | null;
    priority: TaskPriority | null;
    evaluation: TaskEvaluation | null;
    at: string;
  } | null;
  lastReturn: { at: string; reason: string } | null;
  approvedById: TaskPerson | null;
  completedAt: string | null;
  confirmedById: TaskPerson | null;
  evaluation: TaskEvaluation | null;
  cancellation: { at: string; reason: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type TaskHistoryEntry = {
  _id: string;
  actorName: string;
  action:
    | "CREATED"
    | "UPDATED"
    | "SUBMITTED"
    | "APPROVED_STEP"
    | "APPROVED"
    | "RETURNED"
    | "CANCELLED"
    | "FORWARDED"
    | "RECALLED"
    | "PROGRESS"
    | "REPORTED"
    | "COMMENT"
    | "PART_DONE"
    | "PART_UNDONE"
    | "EXTENSION_REQUESTED"
    | "EXTENSION_APPROVED"
    | "EXTENSION_REJECTED"
    | "WAITING"
    | "RESUMED"
    | "PARTS_UPDATED"
    | "PART_CONFIRMED"
    | "PART_UNCONFIRMED";
  note: string;
  changes: Array<{ field: string; from: string; to: string }>;
  attachments?: TaskAttachment[];
  at: string;
};

/** Thao tác server cho phép người đang xem - giao diện chỉ hiện đúng các nút này. */
export type TaskCapabilities = {
  edit: boolean;
  submit: boolean;
  review: boolean;
  returnTargets: ReturnTarget[];
  cancel: boolean;
  /** Chỉ người xử lý chính, khi đang thực hiện. */
  progress: boolean;
  report: boolean;
  /** Chủ trì là Phó ban chuyển tiếp cho trợ lý mình phụ trách. */
  forward: boolean;
  recall: boolean;
  comment: boolean;
  /** Người phối hợp đánh dấu xong / bỏ đánh dấu phần việc của mình. */
  partDone: boolean;
  partUndo: boolean;
  /** Người xử lý chính / chủ trì đề nghị gia hạn. */
  requestExtension: boolean;
  /** Trưởng ban duyệt / từ chối đề nghị gia hạn. */
  decideExtension: boolean;
  /** Sửa danh sách công việc thành phần. */
  editParts: boolean;
  /** Người xử lý chính cập nhật tiến độ từng phần. */
  partProgress: boolean;
  /** Người giao / Trưởng ban xác nhận phần đã xong. */
  confirmPart: boolean;
  /** Người xử lý chính báo chờ phối hợp / tiếp tục. */
  wait: boolean;
  resume: boolean;
};

export type TaskDetail = {
  task: Task;
  history: TaskHistoryEntry[];
  can: TaskCapabilities;
};

export type TaskCounts = Record<TaskView, number>;

export type PickPerson = {
  id: string;
  username: string;
  name: string;
  role: "DEPUTY" | "ASSISTANT";
  /** Chức vụ ghi trên hồ sơ; trống thì hiện theo vai trò. */
  position: string;
};

/** Nhãn màu chức vụ cho ô chọn người: Phó ban xanh dương, trợ lý xanh lá. */
export function personTag(p: PickPerson) {
  return {
    label: p.position || (p.role === "DEPUTY" ? "Phó ban" : "Trợ lý"),
    className:
      p.role === "DEPUTY"
        ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200"
        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  };
}

export type AssignTaskInput = {
  content: string;
  basis?: string;
  fieldId?: string | null;
  output?: string;
  type: TaskType;
  priority: TaskPriority;
  ownerId: string;
  collaboratorIds?: string[];
  startDate?: string;
  dueDate: string;
  attachmentIds?: string[];
};

export type SelfReportInput = {
  content?: string;
  basis?: string;
  fieldId?: string | null;
  output?: string;
  collaboratorIds?: string[];
  startDate?: string;
  dueDate?: string;
  reportedDone?: boolean;
  result?: string;
  attachmentIds?: string[];
  submit?: boolean;
};

export type ApproveInput = {
  type?: TaskType;
  priority?: TaskPriority;
  evaluation?: TaskEvaluation;
  note?: string;
};

// ------------------------------------------------------------------ nhãn

export const STATUS_LABELS: Record<TaskStatus, string> = {
  DRAFT: "Nháp",
  PENDING_REVIEW: "Chờ duyệt",
  RETURNED: "Bị trả lại",
  IN_PROGRESS: "Đang thực hiện",
  PENDING_CONFIRMATION: "Chờ xác nhận",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã huỷ",
};

export const WORK_STATE_LABELS: Record<WorkState, string> = {
  NOT_STARTED: "Chưa thực hiện",
  ACTIVE: "Đang thực hiện",
  WAITING: "Chờ phối hợp",
};

export const TYPE_LABELS: Record<TaskType, string> = {
  REGULAR: "Thường xuyên",
  UNEXPECTED: "Đột xuất",
  KEY: "Trọng tâm",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  NORMAL: "Bình thường",
  HIGH: "Cao",
  VERY_HIGH: "Rất cao",
};

export const EVALUATION_LABELS: Record<TaskEvaluation, string> = {
  EXCELLENT: "Hoàn thành xuất sắc",
  GOOD: "Hoàn thành tốt",
  COMPLETED: "Hoàn thành",
  NOT_COMPLETED: "Không hoàn thành",
};

export const FIELD_LABELS: Record<string, string> = {
  content: "Nội dung",
  basis: "Căn cứ",
  field: "Lĩnh vực",
  output: "Sản phẩm",
  type: "Loại",
  priority: "Mức độ ưu tiên",
  owner: "Chủ trì",
  collaborators: "Phối hợp",
  startDate: "Ngày bắt đầu",
  dueDate: "Hạn hoàn thành",
  reportedDone: "Tình trạng",
  result: "Kết quả",
  attachments: "Đính kèm",
  evaluation: "Đánh giá",
  status: "Trạng thái",
  progress: "Tiến độ",
  partProgress: "Tiến độ phần việc",
};

export const HISTORY_LABELS: Record<TaskHistoryEntry["action"], string> = {
  CREATED: "Tạo",
  UPDATED: "Sửa",
  SUBMITTED: "Gửi duyệt",
  APPROVED_STEP: "Duyệt bước 1",
  APPROVED: "Chốt",
  RETURNED: "Trả lại",
  CANCELLED: "Huỷ",
  FORWARDED: "Chuyển tiếp",
  RECALLED: "Thu hồi",
  PROGRESS: "Cập nhật tiến độ",
  REPORTED: "Báo cáo hoàn thành",
  COMMENT: "Ý kiến",
  PART_DONE: "Phối hợp xong phần việc",
  PART_UNDONE: "Bỏ đánh dấu xong phần việc",
  EXTENSION_REQUESTED: "Đề nghị gia hạn",
  EXTENSION_APPROVED: "Đồng ý gia hạn",
  EXTENSION_REJECTED: "Không đồng ý gia hạn",
  WAITING: "Chờ phối hợp",
  RESUMED: "Tiếp tục thực hiện",
  PARTS_UPDATED: "Sửa công việc thành phần",
  PART_CONFIRMED: "Xác nhận phần việc",
  PART_UNCONFIRMED: "Bỏ xác nhận phần việc",
};

/** Hạn gốc (dữ liệu cũ chưa lưu thì bằng hạn hiện hành). */
export function originalDueOf(task: Task): string | null {
  return task.originalDueDate ?? task.dueDate;
}

/** Người xử lý chính hiện tại (dữ liệu cũ chưa có thì là chủ trì). */
export function handlerOf(task: Task): TaskPerson {
  return task.handlerId ?? task.ownerId;
}

/** Đã chuyển tiếp: người xử lý chính khác chủ trì. */
export function isForwarded(task: Task): boolean {
  return Boolean(task.handlerId && task.handlerId._id !== task.ownerId._id);
}

/** "Đại úy Hoàng Thu Trang". */
export function personName(p?: TaskPerson | null): string {
  if (!p) return "";
  const name = p.fullName?.trim() || p.username;
  return p.rank ? `${p.rank} ${name}` : name;
}

/** Dòng phụ dưới trạng thái: đang chờ ai, bước mấy. */
export function reviewStepText(task: Task): string {
  if (!task.review) return "";
  const twoSteps = Boolean(task.review.deputyId);
  const verb = task.review.kind === "COMPLETION" ? " xác nhận" : "";
  if (task.review.stage === "DEPUTY") {
    return `Bước 1/2: chờ Phó ban ${personName(task.review.deputyId)}${verb}`;
  }
  return twoSteps ? "Bước 2/2: chờ Trưởng ban chốt" : "Chờ Trưởng ban chốt";
}

// ------------------------------------------------------------------ API

export const taskKeys = {
  list: (params: Record<string, unknown>) => ["tasks", "list", params] as const,
  counts: ["tasks", "counts"] as const,
  detail: (id: string) => ["tasks", "detail", id] as const,
  people: (purpose: PickPurpose) => ["tasks", "people", purpose] as const,
};

export type TaskListFilters = {
  status?: TaskStatus | "";
  workState?: WorkState | "";
  type?: TaskType | "";
  /** Lĩnh vực (B1). */
  fieldId?: string;
  priority?: TaskPriority | "";
  /** Chủ trì / xử lý chính / phối hợp. */
  personId?: string;
  dueFrom?: string;
  dueTo?: string;
  overdue?: boolean;
  extensionPending?: boolean;
};

export function fetchTasks(
  params: TaskListFilters & {
    view: TaskView;
    q?: string;
    page: number;
    limit: number;
  },
): Promise<PaginatedResult<Task>> {
  return unwrapPaginated(
    api.get<ApiResponse<Task[]>>("/tasks", {
      params: {
        view: params.view,
        page: params.page,
        limit: params.limit,
        ...(params.status ? { status: params.status } : {}),
        ...(params.workState ? { workState: params.workState } : {}),
        ...(params.type ? { type: params.type } : {}),
        ...(params.fieldId ? { fieldId: params.fieldId } : {}),
        ...(params.priority ? { priority: params.priority } : {}),
        ...(params.personId ? { personId: params.personId } : {}),
        ...(params.dueFrom ? { dueFrom: params.dueFrom } : {}),
        ...(params.dueTo ? { dueTo: params.dueTo } : {}),
        ...(params.overdue ? { overdue: true } : {}),
        ...(params.extensionPending ? { extensionPending: true } : {}),
        ...(params.q?.trim() ? { q: params.q.trim() } : {}),
      },
    }),
  );
}

export function fetchTaskCounts() {
  return unwrapData(api.get<ApiResponse<TaskCounts>>("/tasks/counts"));
}

export function fetchTask(id: string) {
  return unwrapData(api.get<ApiResponse<TaskDetail>>(`/tasks/${id}`));
}

export type PickPurpose = "assign" | "self-report" | "forward";

export function fetchPickPeople(purpose: PickPurpose) {
  return unwrapData(
    api.get<ApiResponse<PickPerson[]>>(`/tasks/people/${purpose}`),
  );
}

type Saved = { id: string; code?: string };

export function createAssignedTask(input: AssignTaskInput) {
  return api.post<ApiResponse<Saved>>("/tasks", input).then((r) => r.data);
}

export function updateAssignedTask(
  id: string,
  input: Partial<AssignTaskInput>,
) {
  return api
    .patch<ApiResponse<Saved>>(`/tasks/${id}`, input)
    .then((r) => r.data);
}

export function createSelfReport(input: SelfReportInput) {
  return api
    .post<ApiResponse<Saved>>("/tasks/self-reports", input)
    .then((r) => r.data);
}

export function updateSelfReport(id: string, input: SelfReportInput) {
  return api
    .patch<ApiResponse<Saved>>(`/tasks/self-reports/${id}`, input)
    .then((r) => r.data);
}

export function submitTask(id: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/submit`)
    .then((r) => r.data);
}

export function approveTask(id: string, input: ApproveInput) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/approve`, input)
    .then((r) => r.data);
}

export function returnTask(id: string, reason: string, to: ReturnTarget) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/return`, { reason, to })
    .then((r) => r.data);
}

export function cancelTask(id: string, reason: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/cancel`, { reason })
    .then((r) => r.data);
}

export function forwardTask(
  id: string,
  input: { handlerId: string; collaboratorIds?: string[]; note?: string },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/forward`, input)
    .then((r) => r.data);
}

export function recallTask(id: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/recall`)
    .then((r) => r.data);
}

export function updateProgress(
  id: string,
  input: { progress: number; note: string; attachmentIds?: string[] },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/progress`, input)
    .then((r) => r.data);
}

export function reportDone(
  id: string,
  input: { result: string; attachmentIds?: string[] },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/report`, input)
    .then((r) => r.data);
}

export function markPartDone(
  id: string,
  input: { note?: string; attachmentIds?: string[] },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/part-done`, input)
    .then((r) => r.data);
}

export function markPartUndone(id: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/part-undone`)
    .then((r) => r.data);
}

/** Người phối hợp đã xong phần việc chưa (chỉ tính người còn là phối hợp). */
export function partDoneOf(task: Task, userId: string) {
  return (task.collaboratorDone ?? []).find((d) => d.userId === userId) ?? null;
}

export type TaskPartInput = {
  id?: string;
  title: string;
  weight: number;
  output?: string;
  dueDate?: string;
};

export function saveTaskParts(id: string, parts: TaskPartInput[]) {
  return api
    .put<ApiResponse<Saved>>(`/tasks/${id}/parts`, { parts })
    .then((r) => r.data);
}

export function updatePartProgress(
  id: string,
  partId: string,
  input: { progress: number; note: string; attachmentIds?: string[] },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/parts/${partId}/progress`, input)
    .then((r) => r.data);
}

export function confirmTaskPart(id: string, partId: string, confirm: boolean) {
  return api
    .post<ApiResponse<Saved>>(
      `/tasks/${id}/parts/${partId}/${confirm ? "confirm" : "unconfirm"}`,
    )
    .then((r) => r.data);
}

export function setTaskWaiting(id: string, note: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/waiting`, { note })
    .then((r) => r.data);
}

export function resumeTask(id: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/resume`)
    .then((r) => r.data);
}

export function requestExtension(
  id: string,
  input: { dueDate: string; reason: string },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/extension`, input)
    .then((r) => r.data);
}

export function approveExtension(
  id: string,
  input: { dueDate?: string; note?: string },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/extension/approve`, input)
    .then((r) => r.data);
}

export function rejectExtension(id: string, reason: string) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/extension/reject`, { reason })
    .then((r) => r.data);
}

export function commentTask(
  id: string,
  input: { note: string; attachmentIds?: string[] },
) {
  return api
    .post<ApiResponse<Saved>>(`/tasks/${id}/comments`, input)
    .then((r) => r.data);
}
