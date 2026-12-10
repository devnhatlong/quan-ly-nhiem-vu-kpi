"use client";

import { SearchableSelect } from "@/components/common/searchable-select";
import { useFields } from "@/features/fields/api";

/**
 * Ô chọn lĩnh vực (B1). Chỉ liệt kê lĩnh vực đang dùng; giá trị cũ đã ngừng
 * dùng vẫn hiện đúng tên để không mất khi sửa.
 */
export function FieldSelect({
  value,
  onChange,
  emptyLabel = "(chưa chọn)",
  disabled,
  triggerClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  emptyLabel?: string;
  disabled?: boolean;
  triggerClassName?: string;
}) {
  const { fields, active } = useFields();
  const current = fields.find((f) => f._id === value);
  const options = [
    { value: "", label: emptyLabel },
    ...active.map((f) => ({ value: f._id, label: f.name, keywords: f.code })),
    ...(current && !current.isActive
      ? [{ value: current._id, label: `${current.name} (ngừng dùng)` }]
      : []),
  ];
  return (
    <SearchableSelect
      value={value}
      onValueChange={onChange}
      options={options}
      placeholder={emptyLabel}
      searchPlaceholder="Tìm lĩnh vực..."
      disabled={disabled}
      triggerClassName={triggerClassName}
    />
  );
}
