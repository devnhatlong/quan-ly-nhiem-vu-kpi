export enum Permission {
  USER_VIEW = 'user.view',
  USER_MANAGE = 'user.manage',

  DEPARTMENT_VIEW = 'department.view',
  DEPARTMENT_MANAGE = 'department.manage',

  ROLE_ASSIGN = 'role.assign',

  /** Chọn Phó ban phụ trách trợ lý trong Ban. */
  SUPERVISION_MANAGE = 'supervision.manage',

  /** Xem nhiệm vụ trong phạm vi của mình. */
  TASK_VIEW = 'task.view',
  /** Giao nhiệm vụ (Trưởng ban, Phó ban). */
  TASK_ASSIGN = 'task.assign',
  /** Lập bản tự khai gửi lên (Phó ban, trợ lý). */
  TASK_SELF_REPORT = 'task.self_report',
  /** Duyệt / trả lại bản gửi lên (Phó ban bước 1, Trưởng ban chốt). */
  TASK_REVIEW = 'task.review',

  /** Xem kế hoạch năm / quý / tháng / tuần của Ban. */
  PLAN_VIEW = 'plan.view',
  /** Lập, sửa, kế thừa kế hoạch (Trưởng ban, Phó ban); ban hành: Trưởng ban. */
  PLAN_MANAGE = 'plan.manage',

  /** Xem hồ sơ chuyên ngành (huấn luyện, xe máy, kho trạm...) của Ban. */
  DOSSIER_VIEW = 'dossier.view',
  /** Lập, đóng hồ sơ chuyên ngành (Trưởng ban, Phó ban). */
  DOSSIER_MANAGE = 'dossier.manage',

  /** Danh mục dùng chung (lĩnh vực...). Quyền quản trị. */
  CATALOG_MANAGE = 'catalog.manage',

  SYSTEM_CONFIG = 'system.config',
}

/**
 * Tiền tố quyền NGHIỆP VỤ. Quản trị hệ thống không tự có các quyền này: muốn
 * làm nghiệp vụ thì tài khoản phải giữ thêm vai trò nghiệp vụ (khách hàng
 * 2026-12-07: "Trưởng ban và quản trị hệ thống là 1 anh" - một tài khoản giữ
 * cả SUPER_ADMIN và HEAD). Phân hệ nghiệp vụ mới thì thêm tiền tố vào đây.
 */
const BUSINESS_PERMISSION_PREFIXES = ['task.', 'plan.', 'dossier.'];

export function isBusinessPermission(code: string): boolean {
  return BUSINESS_PERMISSION_PREFIXES.some((prefix) => code.startsWith(prefix));
}

/** Quyền quản trị hệ thống luôn có, bất kể bảng quyền của vai trò trong CSDL. */
export const ADMIN_PERMISSIONS: string[] = Object.values(Permission).filter(
  (code) => !isBusinessPermission(code),
);
