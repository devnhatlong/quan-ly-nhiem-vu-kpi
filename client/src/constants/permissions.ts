/**
 * Mã quyền - phải khớp `server/src/common/enums/permission.enum.ts`.
 *
 * Client chỉ dùng để ẩn/hiện menu và chặn điều hướng cho đỡ bấm vào chỗ sẽ ăn
 * 403. Chốt chặn thật là PermissionsGuard bên server, nên lệch ở đây không mở
 * thêm quyền cho ai.
 */
export const PERM = {
  USER_VIEW: "user.view",
  USER_MANAGE: "user.manage",

  DEPARTMENT_VIEW: "department.view",
  DEPARTMENT_MANAGE: "department.manage",

  ROLE_ASSIGN: "role.assign",

  SUPERVISION_MANAGE: "supervision.manage",

  TASK_VIEW: "task.view",
  TASK_ASSIGN: "task.assign",
  TASK_SELF_REPORT: "task.self_report",
  TASK_REVIEW: "task.review",

  PLAN_VIEW: "plan.view",
  PLAN_MANAGE: "plan.manage",

  DOSSIER_VIEW: "dossier.view",
  DOSSIER_MANAGE: "dossier.manage",

  CATALOG_MANAGE: "catalog.manage",

  SYSTEM_CONFIG: "system.config",
} as const;

export type PermissionCode = (typeof PERM)[keyof typeof PERM];
