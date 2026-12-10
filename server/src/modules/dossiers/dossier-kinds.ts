/**
 * Hồ sơ chuyên ngành (D4) - các phân hệ 07–14 của đề cương bổ sung dùng chung
 * một khung: hồ sơ, mốc / hạn, mục kiểm tra - tồn tại - khắc phục, tệp minh
 * chứng, nhiệm vụ liên quan. Chỗ khác nhau giữa các phân hệ chỉ là vài
 * "thuộc tính riêng" khai ở đây.
 *
 * Thuộc tính riêng là ĐỀ XUẤT, chờ khách chốt (Q8). Thêm / bớt thuộc tính chỉ
 * sửa bảng này, không phải đổi CSDL (lưu dạng key → giá trị).
 *
 * `due: true` (chỉ với kiểu date): ngày đó là một hạn phải nhắc - đi chung
 * luồng nhắc hạn với nhiệm vụ (E2).
 */
export const DOSSIER_KINDS = [
  'TRAINING',
  'CONTEST',
  'SAFETY',
  'CVD50',
  'VEHICLE',
  'DEPOT',
  'RESEARCH',
  'REMEDIATION',
] as const;
export type DossierKind = (typeof DOSSIER_KINDS)[number];

export type AttrType = 'text' | 'number' | 'date' | 'select';
export type AttrDef = {
  key: string;
  label: string;
  type: AttrType;
  options?: string[];
  due?: boolean;
};

export type KindDef = {
  kind: DossierKind;
  /** Mã ngắn trong mã hồ sơ: HS-HL-2026-001. */
  short: string;
  label: string;
  /** Lĩnh vực (B1) gắn mặc định khi lập hồ sơ. */
  fieldCode: string;
  /** Tên gọi cho danh sách mục kiểm tra của phân hệ này. */
  checksLabel: string;
  attrs: AttrDef[];
};

export const KIND_DEFS: Record<DossierKind, KindDef> = {
  TRAINING: {
    kind: 'TRAINING',
    short: 'HL',
    label: 'Huấn luyện',
    fieldCode: 'HL',
    checksLabel: 'Nội dung huấn luyện / kết quả kiểm tra',
    attrs: [
      { key: 'target', label: 'Đối tượng', type: 'text' },
      { key: 'headcount', label: 'Quân số', type: 'number' },
      { key: 'location', label: 'Địa điểm', type: 'text' },
      { key: 'hours', label: 'Thời gian (giờ)', type: 'number' },
    ],
  },
  CONTEST: {
    kind: 'CONTEST',
    short: 'HT',
    label: 'Hội thi, kiểm tra',
    fieldCode: 'HT',
    checksLabel: 'Nội dung thi / kiểm tra',
    attrs: [
      {
        key: 'level',
        label: 'Cấp tổ chức',
        type: 'select',
        options: ['Ban', 'Đơn vị', 'Trên giao'],
      },
      { key: 'organizer', label: 'Đơn vị tổ chức / kiểm tra', type: 'text' },
      { key: 'ranking', label: 'Kết quả, xếp loại', type: 'text' },
    ],
  },
  SAFETY: {
    kind: 'SAFETY',
    short: 'AT',
    label: 'ATVSLĐ, PCCC',
    fieldCode: 'AT',
    checksLabel: 'Mục kiểm tra an toàn',
    attrs: [
      {
        key: 'area',
        label: 'Loại',
        type: 'select',
        options: ['ATVSLĐ', 'PCCC', 'Cả hai'],
      },
      { key: 'site', label: 'Khu vực, cơ sở', type: 'text' },
      { key: 'plan', label: 'Phương án / quyết định', type: 'text' },
      {
        key: 'nextInspection',
        label: 'Hạn kiểm tra định kỳ',
        type: 'date',
        due: true,
      },
    ],
  },
  CVD50: {
    kind: 'CVD50',
    short: 'VD',
    label: 'Cuộc vận động 50',
    fieldCode: 'CVD50',
    checksLabel: 'Tiêu chí',
    attrs: [
      { key: 'unit', label: 'Đơn vị', type: 'text' },
      { key: 'period', label: 'Giai đoạn / năm', type: 'text' },
      { key: 'ranking', label: 'Kết quả, xếp loại', type: 'text' },
    ],
  },
  VEHICLE: {
    kind: 'VEHICLE',
    short: 'XM',
    label: 'Xe máy, vận tải',
    fieldCode: 'XM',
    checksLabel: 'Mục kiểm tra kỹ thuật',
    attrs: [
      { key: 'plate', label: 'Biển số', type: 'text' },
      { key: 'model', label: 'Loại xe', type: 'text' },
      { key: 'driver', label: 'Lái xe phụ trách', type: 'text' },
      {
        key: 'inspectionDue',
        label: 'Hạn đăng kiểm',
        type: 'date',
        due: true,
      },
      {
        key: 'insuranceDue',
        label: 'Hạn bảo hiểm',
        type: 'date',
        due: true,
      },
      {
        key: 'maintenanceDue',
        label: 'Hạn bảo dưỡng',
        type: 'date',
        due: true,
      },
    ],
  },
  DEPOT: {
    kind: 'DEPOT',
    short: 'KT',
    label: 'Kho, trạm',
    fieldCode: 'KT',
    checksLabel: 'Mục kiểm tra kho',
    attrs: [
      { key: 'location', label: 'Vị trí', type: 'text' },
      { key: 'keeper', label: 'Thủ kho / trạm trưởng', type: 'text' },
      {
        key: 'nextStocktake',
        label: 'Hạn kiểm kê',
        type: 'date',
        due: true,
      },
    ],
  },
  RESEARCH: {
    kind: 'RESEARCH',
    short: 'DT',
    label: 'Đề tài, sáng kiến',
    fieldCode: 'DT',
    checksLabel: 'Nội dung nghiên cứu / nghiệm thu',
    attrs: [
      {
        key: 'type',
        label: 'Loại',
        type: 'select',
        options: ['Đề tài', 'Sáng kiến'],
      },
      {
        key: 'level',
        label: 'Cấp',
        type: 'select',
        options: ['Cơ sở', 'Ngành', 'Bộ', 'Nhà nước'],
      },
      { key: 'leader', label: 'Chủ nhiệm / tác giả', type: 'text' },
      { key: 'budget', label: 'Kinh phí (đồng)', type: 'number' },
      { key: 'acceptance', label: 'Kết quả nghiệm thu', type: 'text' },
    ],
  },
  REMEDIATION: {
    kind: 'REMEDIATION',
    short: 'KP',
    label: 'Kết luận, khắc phục',
    fieldCode: 'KP',
    checksLabel: 'Tồn tại, hạn chế phải khắc phục',
    attrs: [
      { key: 'docNo', label: 'Số kết luận', type: 'text' },
      { key: 'issuer', label: 'Cơ quan kết luận', type: 'text' },
      { key: 'issuedDate', label: 'Ngày kết luận', type: 'date' },
    ],
  },
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lọc thuộc tính theo bảng của phân hệ: bỏ khoá lạ, chuẩn hoá giá trị. Trả
 * thông báo lỗi đầu tiên gặp (nếu có).
 */
export function cleanAttrs(
  kind: DossierKind,
  input: Record<string, unknown> | undefined,
): { attrs: Record<string, string>; error?: string } {
  const attrs: Record<string, string> = {};
  if (!input) return { attrs };
  for (const def of KIND_DEFS[kind].attrs) {
    const raw = input[def.key];
    if (raw === undefined || raw === null) continue;
    const value = (
      typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''
    ).trim();
    if (!value) continue;
    if (value.length > 500) return { attrs, error: `${def.label}: quá dài.` };
    if (def.type === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) {
      return { attrs, error: `${def.label} phải là số.` };
    }
    if (def.type === 'date' && !YMD.test(value)) {
      return { attrs, error: `${def.label}: ngày không hợp lệ.` };
    }
    if (def.type === 'select' && def.options && !def.options.includes(value)) {
      return {
        attrs,
        error: `${def.label}: giá trị không có trong danh sách.`,
      };
    }
    attrs[def.key] = value;
  }
  return { attrs };
}
