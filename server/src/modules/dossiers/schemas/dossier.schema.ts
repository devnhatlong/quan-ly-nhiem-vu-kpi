import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

import {
  TaskAttachment,
  TaskAttachmentSchema,
} from '@/modules/tasks/schemas/task.schema';
import { DOSSIER_KINDS, type DossierKind } from '../dossier-kinds';

export const DOSSIER_STATUSES = ['OPEN', 'CLOSED'] as const;
export type DossierStatus = (typeof DOSSIER_STATUSES)[number];

/** PENDING: chưa kiểm tra; PASS: đạt; FAIL: có tồn tại, phải khắc phục. */
export const CHECK_RESULTS = ['PENDING', 'PASS', 'FAIL'] as const;
export type CheckResult = (typeof CHECK_RESULTS)[number];

/** Mốc / hạn của hồ sơ - đến hạn thì nhắc như nhiệm vụ (E2). */
@Schema()
export class DossierMilestone {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ type: String, default: null })
  dueDate!: string | null;

  @Prop({ type: Date, default: null })
  doneAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  doneById!: Types.ObjectId | null;

  @Prop({ default: '', trim: true })
  note!: string;
}
export const DossierMilestoneSchema =
  SchemaFactory.createForClass(DossierMilestone);

/**
 * Mục kiểm tra / tiêu chí / tồn tại. Kết quả "không đạt" thì phải có biện
 * pháp khắc phục và hạn khắc phục; khắc phục xong ghi ngày.
 */
@Schema()
export class DossierCheck {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ type: String, enum: CHECK_RESULTS, default: 'PENDING' })
  result!: CheckResult;

  @Prop({ default: '', trim: true })
  note!: string;

  @Prop({ default: '', trim: true })
  remedy!: string;

  @Prop({ type: String, default: null })
  remedyDueDate!: string | null;

  @Prop({ type: String, default: null })
  fixedDate!: string | null;
}
export const DossierCheckSchema = SchemaFactory.createForClass(DossierCheck);

@Schema({ _id: false })
export class DossierLog {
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
export const DossierLogSchema = SchemaFactory.createForClass(DossierLog);

@Schema({ timestamps: true, collection: 'dossiers' })
export class Dossier {
  @Prop({ type: Types.ObjectId, ref: 'Department', required: true })
  departmentId!: Types.ObjectId;

  @Prop({ type: String, enum: DOSSIER_KINDS, required: true })
  kind!: DossierKind;

  /** HS-HL-2026-001. */
  @Prop({ required: true })
  code!: string;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ default: '', trim: true })
  description!: string;

  /** Căn cứ - kế hoạch, chỉ thị, kết luận... */
  @Prop({ default: '', trim: true })
  basis!: string;

  @Prop({ type: Types.ObjectId, ref: 'Field', default: null })
  fieldId!: Types.ObjectId | null;

  /** Người phụ trách hồ sơ - được cập nhật mốc, kiểm tra, tệp. */
  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  ownerId!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  startDate!: string | null;

  @Prop({ type: String, default: null })
  endDate!: string | null;

  @Prop({ type: String, enum: DOSSIER_STATUSES, default: 'OPEN' })
  status!: DossierStatus;

  /** Kết quả / kết luận chung khi đóng hồ sơ. */
  @Prop({ default: '', trim: true })
  conclusion!: string;

  /** Thuộc tính riêng của phân hệ - xem `KIND_DEFS`. */
  @Prop({ type: Object, default: {} })
  attrs!: Record<string, string>;

  @Prop({ type: [DossierMilestoneSchema], default: [] })
  milestones!: Types.DocumentArray<DossierMilestone>;

  @Prop({ type: [DossierCheckSchema], default: [] })
  checks!: Types.DocumentArray<DossierCheck>;

  @Prop({ type: [TaskAttachmentSchema], default: [] })
  attachments!: TaskAttachment[];

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Task' }], default: [] })
  taskIds!: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  createdById!: Types.ObjectId;

  @Prop({ type: Date, default: null })
  closedAt!: Date | null;

  @Prop({ type: [DossierLogSchema], default: [] })
  log!: DossierLog[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type DossierDocument = HydratedDocument<Dossier>;
export const DossierSchema = SchemaFactory.createForClass(Dossier);
DossierSchema.index({ departmentId: 1, kind: 1, status: 1 });
DossierSchema.index({ departmentId: 1, code: 1 }, { unique: true });
DossierSchema.index({ taskIds: 1 });
