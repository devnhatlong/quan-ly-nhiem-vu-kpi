import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** Mặc định theo đề cương (C7): nhắc khi còn 5 ngày, 2 ngày, đến hạn, quá hạn. */
export const DEFAULT_ALERT_SETTINGS = {
  thresholds: [5, 2],
  dueToday: true,
  overdue: true,
  /** Quá hạn: nhắc lại mỗi N ngày; 0 = chỉ nhắc một lần. */
  overdueRepeatDays: 3,
  /** Cửa sổ "đến hạn trong N ngày" trên màn hình điều hành. */
  dueSoonDays: 7,
};

/** Ngưỡng cảnh báo / nhắc việc của một Ban - Trưởng ban chỉnh. */
@Schema({ timestamps: true, collection: 'alert_settings' })
export class AlertSettings {
  @Prop({
    type: Types.ObjectId,
    ref: 'Department',
    required: true,
    unique: true,
  })
  departmentId!: Types.ObjectId;

  @Prop({ type: [Number], default: DEFAULT_ALERT_SETTINGS.thresholds })
  thresholds!: number[];

  @Prop({ default: DEFAULT_ALERT_SETTINGS.dueToday })
  dueToday!: boolean;

  @Prop({ default: DEFAULT_ALERT_SETTINGS.overdue })
  overdue!: boolean;

  @Prop({ default: DEFAULT_ALERT_SETTINGS.overdueRepeatDays })
  overdueRepeatDays!: number;

  @Prop({ default: DEFAULT_ALERT_SETTINGS.dueSoonDays })
  dueSoonDays!: number;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedById!: Types.ObjectId | null;
}

export type AlertSettingsDocument = HydratedDocument<AlertSettings>;
export const AlertSettingsSchema = SchemaFactory.createForClass(AlertSettings);
