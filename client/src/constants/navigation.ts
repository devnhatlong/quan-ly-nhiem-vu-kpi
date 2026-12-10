import type { LucideIcon } from "lucide-react";
import {
  CalendarRange,
  ClipboardList,
  FolderKanban,
  Gauge,
  KeyRound,
  Network,
  Settings,
  Shapes,
  Shield,
  UserCog,
  Users,
} from "lucide-react";

import { APP_LOGO, APP_NAME } from "@/constants/app";
import { PERM } from "@/constants/permissions";

export type NavSubItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Nếu có: chỉ hiện khi user có ít nhất một trong các quyền này. */
  permissions?: string[];
  /** Nếu có: phải giữ thêm một trong các vai trò này mới hiện. */
  roles?: string[];
  /** Có một quyền trong đây thì bỏ qua `roles` - xem `NavItem`. */
  rolesExemptPermissions?: string[];
};

export type NavItem = {
  title: string;
  href?: string;
  icon: LucideIcon;
  children?: NavSubItem[];
  /**
   * Nếu có: chỉ hiện khi user có ít nhất một trong các quyền này.
   * Nhóm menu bỏ trống thì hiện khi còn ít nhất một mục con hiện được.
   */
  permissions?: string[];
  /**
   * Nếu có: phải giữ thêm một trong các vai trò này mới hiện - TRỪ KHI user có
   * một quyền trong `rolesExemptPermissions`.
   */
  roles?: string[];
  rolesExemptPermissions?: string[];
};

export const NAV_ITEMS: NavItem[] = [
  {
    title: "Tổng quan",
    href: "/dashboard",
    icon: Gauge,
  },
  {
    title: "Giao nhiệm vụ",
    href: "/tasks",
    icon: ClipboardList,
    permissions: [PERM.TASK_VIEW],
  },
  {
    title: "Kế hoạch",
    href: "/plans",
    icon: CalendarRange,
    permissions: [PERM.PLAN_VIEW],
  },
  {
    // Phân hệ 07–14 (huấn luyện, hội thi, ATVSLĐ, CVĐ50, xe máy, kho trạm,
    // đề tài, khắc phục): một menu, mỗi phân hệ một tab.
    title: "Hồ sơ chuyên ngành",
    href: "/dossiers",
    icon: FolderKanban,
    permissions: [PERM.DOSSIER_VIEW],
  },
  {
    title: "Tổ chức",
    icon: Network,
    // Không đặt quyền ở nhóm: mỗi mục con tự quyết, nhóm hiện khi còn mục nào.
    children: [
      {
        title: "Đơn vị",
        href: "/organization/units",
        icon: Network,
        permissions: [PERM.DEPARTMENT_VIEW],
      },
      {
        title: "Vai trò",
        href: "/organization/roles",
        icon: Shield,
        permissions: [PERM.ROLE_ASSIGN],
      },
      {
        // Danh sách quyền đọc bằng role.assign; sửa mới cần system.config.
        // Gán theo quyền đọc để menu không hiện ra trang load lên là 403.
        title: "Quyền",
        href: "/organization/permissions",
        icon: KeyRound,
        permissions: [PERM.ROLE_ASSIGN],
      },
      {
        title: "Người dùng",
        href: "/organization/employees",
        icon: Users,
        permissions: [PERM.USER_VIEW],
      },
      {
        // Phó ban nào phụ trách trợ lý nào - phạm vi quản lý của Phó ban.
        // Việc của Trưởng ban trong Ban mình; quản trị hệ thống (không thuộc
        // Ban nào) chỉ quản lý Đơn vị, Người dùng.
        title: "Phân công phụ trách",
        href: "/organization/supervision",
        icon: UserCog,
        permissions: [PERM.SUPERVISION_MANAGE],
        roles: ["HEAD"],
      },
      {
        // Danh mục lĩnh vực (B1) - ai đăng nhập cũng đọc được qua API, nhưng
        // trang quản lý chỉ hiện với người được sửa danh mục.
        title: "Lĩnh vực",
        href: "/organization/fields",
        icon: Shapes,
        permissions: [PERM.CATALOG_MANAGE],
      },
    ],
  },
  {
    // Hồ sơ + đổi mật khẩu của CHÍNH người dùng, không phải cấu hình hệ thống.
    // Ai đăng nhập cũng phải vào được, nên không gắn quyền.
    title: "Cài đặt",
    href: "/settings",
    icon: Settings,
  },
];

/** Đường không nằm trong menu nhưng vẫn phải chặn. */
const EXTRA_PATH_PERMISSIONS: Record<string, string[]> = {};

/**
 * Bảng đường dẫn → quyền, dựng thẳng từ NAV_ITEMS để menu và guard không bao
 * giờ lệch nhau. Mục con không khai quyền thì thừa hưởng của nhóm.
 */
const PATH_PERMISSIONS: Array<[string, string[]]> = (() => {
  const entries: Array<[string, string[]]> = [];

  for (const item of NAV_ITEMS) {
    if (item.href && item.permissions?.length) {
      entries.push([item.href, item.permissions]);
    }
    for (const child of item.children ?? []) {
      const permissions = child.permissions?.length
        ? child.permissions
        : item.permissions;
      if (permissions?.length) entries.push([child.href, permissions]);
    }
  }

  for (const [href, permissions] of Object.entries(EXTRA_PATH_PERMISSIONS)) {
    entries.push([href, permissions]);
  }

  // Khớp đường dài trước, để đường con không bị đường cha nuốt.
  return entries.sort((a, b) => b[0].length - a[0].length);
})();

/** Quyền cần có để vào một path, null nghĩa là ai đăng nhập cũng vào được. */
export function pathRequiresPermissions(
  pathname: string,
): readonly string[] | null {
  const hit = PATH_PERMISSIONS.find(
    ([href]) => pathname === href || pathname.startsWith(`${href}/`),
  );
  return hit ? hit[1] : null;
}

export const SIDEBAR_BRAND = {
  title: APP_NAME,
  /** Tên trên sidebar ngắt đúng chỗ - cạnh logo chỉ còn ~168px. */
  subtitleLines: ["Quản lý, điều hành", "& đánh giá nhiệm vụ"],
  logo: APP_LOGO,
} as const;
