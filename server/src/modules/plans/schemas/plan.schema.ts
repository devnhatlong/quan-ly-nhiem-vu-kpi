import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

import { PLAN_LEVELS, type PlanLevel } from '../plan-period';

export const PLAN_STATUSES = ['DRAFT', 'ISSUED'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/**
 * Nguồn của một nội dung kế hoạch:
 * - MANUAL: lập trực tiếp ở kỳ này.
 * - UPPER: nhiệm vụ cấp trên giao, ghi làm căn cứ (C1).
 * - INHERITED: kế thừa từ nội dung của kế hoạch cấp trên (C2).
 * - CARRIED: việc tồn kỳ trước chuyển sang, giữ hạn gốc (C3).
 * - TASK: nhiệm vụ phát sinh / đến hạn đưa vào kế hoạch (C3).
 */
export const PLAN_ITEM_ORIGINS = [
  'MANUAL',
  'UPPER',
  'INHERITED',
  'CARRIED',
  'TASK',
] as const;
export type PlanItemOrigin = (typeof PLAN_ITEM_ORIGINS)[number];

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class PlanItem {
  _id!: Types.ObjectId;

  /** Mã nội dung trong kỳ, VD KH-2026-Q1.03. */
  @Prop({ required: true })
  code!: string;

  /** Mã gốc: mã nội dung ở kỳ cao nhất mà nó kế thừa / chuyển tiếp từ đó. */
  @Prop({ required: true })
  rootCode!: string;

  @Prop({ required: true, trim: true })
  title!: string;

  /** Sản phẩm đầu ra. */
  @Prop({ default: '', trim: true })
  output!: string;

  /** Căn cứ - văn bản / chỉ thị của cấp trên (bắt buộc với UPPER). */
  @Prop({ default: '', trim: true })
  basis!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  ownerId!: Types.ObjectId | null;

  /** Lĩnh vực (B1). */
  @Prop({ type: Types.ObjectId, ref: 'Field', default: null })
  fieldId!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  dueDate!: string | null;

  /** Hạn gốc - giữ nguyên khi kế thừa / chuyển kỳ. */
  @Prop({ type: String, default: null })
  originalDueDate!: string | null;

  /** Trọng số trong kế hoạch (tương đối, mặc định 1). */
  @Prop({ default: 1, min: 1, max: 100 })
  weight!: number;

  @Prop({ type: String, enum: PLAN_ITEM_ORIGINS, default: 'MANUAL' })
  origin!: PlanItemOrigin;

  @Prop({ type: Types.ObjectId, default: null })
  sourcePlanId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  sourceItemId!: Types.ObjectId | null;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Task' }], default: [] })
  taskIds!: Types.ObjectId[];

  @Prop({ default: '', trim: true })
  note!: string;

  createdAt?: Date;
}
export const PlanItemSchema = SchemaFactory.createForClass(PlanItem);

/** Lịch sử kế hoạch - chỉ ghi thêm. */
@Schema({ _id: false })
export class PlanLog {
  @Prop({ type: Date, required: true })
  at!: Date;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  actorId!: Types.ObjectId;

  @Prop({ required: true })
  actorName!: string;

  @Prop({ required: true })
  action!: string;

  @Prop({ default: '' })
  note!: string;
}
export const PlanLogSchema = SchemaFactory.createForClass(PlanLog);

@Schema({ timestamps: true, collection: 'plans' })
export class Plan {
  @Prop({ type: Types.ObjectId, ref: 'Department', required: true })
  departmentId!: Types.ObjectId;

  @Prop({ type: String, enum: PLAN_LEVELS, required: true })
  level!: PlanLevel;

  /** Năm của kỳ (tuần: năm ISO). */
  @Prop({ required: true })
  year!: number;

  /** Quý 1–4, tháng 1–12, tuần ISO 1–53; năm: 0. */
  @Prop({ required: true })
  period!: number;

  @Prop({ required: true })
  code!: string;

  @Prop({ required: true, trim: true })
  title!: string;

  /** Căn cứ chung của kế hoạch (chỉ thị, kế hoạch cấp trên...). */
  @Prop({ default: '', trim: true })
  basis!: string;

  @Prop({ required: true })
  startDate!: string;

  @Prop({ required: true })
  endDate!: string;

  @Prop({ type: String, enum: PLAN_STATUSES, default: 'DRAFT' })
  status!: PlanStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdById!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  issuedById!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  issuedAt!: Date | null;

  @Prop({ default: 0 })
  itemSeq!: number;

  @Prop({ type: [PlanItemSchema], default: [] })
  items!: Types.DocumentArray<PlanItem>;

  @Prop({ type: [PlanLogSchema], default: [] })
  log!: PlanLog[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type PlanDocument = HydratedDocument<Plan>;
export const PlanSchema = SchemaFactory.createForClass(Plan);
PlanSchema.index(
  { departmentId: 1, level: 1, year: 1, period: 1 },
  { unique: true },
);
PlanSchema.index({ departmentId: 1, startDate: 1, endDate: 1 });
PlanSchema.index({ 'items.taskIds': 1 });
PlanSchema.index({ 'items.sourceItemId': 1 });
