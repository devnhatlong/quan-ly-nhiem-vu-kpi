import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * Lĩnh vực (mặt công tác) - B1, A3. Danh mục sửa được: khách chốt danh mục
 * chính thức (Q3) thì chỉ sửa dữ liệu. Không xoá, chỉ ngừng dùng, để nhiệm vụ
 * cũ vẫn hiện đúng tên.
 */
@Schema({ timestamps: true, collection: 'fields' })
export class Field {
  @Prop({ required: true, unique: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: 0 })
  sortOrder!: number;

  @Prop({ default: true })
  isActive!: boolean;
}

export type FieldDocument = HydratedDocument<Field>;
export const FieldSchema = SchemaFactory.createForClass(Field);

/** Danh mục ban đầu theo góp ý demo (A3) và 15 phân hệ của đề cương. */
export const DEFAULT_FIELDS: Array<{ code: string; name: string }> = [
  { code: 'KH', name: 'Kế hoạch, tổng hợp' },
  { code: 'NS', name: 'Ngân sách' },
  { code: 'MS', name: 'Mua sắm, hợp đồng' },
  { code: 'PH', name: 'Công tác phối hợp' },
  { code: 'VB', name: 'Văn bản, báo cáo' },
  { code: 'HL', name: 'Huấn luyện' },
  { code: 'HT', name: 'Hội thi, kiểm tra' },
  { code: 'AT', name: 'ATVSLĐ, PCCC' },
  { code: 'CVD50', name: 'Cuộc vận động 50' },
  { code: 'XM', name: 'Xe máy, vận tải' },
  { code: 'KT', name: 'Kho, trạm' },
  { code: 'DT', name: 'Đề tài, sáng kiến' },
  { code: 'KP', name: 'Kết luận, khắc phục' },
  { code: 'KHAC', name: 'Khác' },
];
