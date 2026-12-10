import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  TASK_EVALUATIONS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  WORK_STATES,
  YMD_PATTERN,
  type WorkState,
  type TaskEvaluation,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
} from '../task.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Trường chung của nhiệm vụ giao và bản tự khai. */
class TaskFieldsDto {
  @ApiPropertyOptional({
    description: 'Căn cứ: kế hoạch, công văn, ý kiến chỉ huy...',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  basis?: string;

  @ApiPropertyOptional({ description: 'Id lĩnh vực; null / rỗng để bỏ' })
  @IsOptional()
  @IsString()
  fieldId?: string | null;

  @ApiPropertyOptional({ description: 'Sản phẩm đầu ra' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(trim)
  output?: string;

  @ApiPropertyOptional({ type: [String], description: 'Id người phối hợp' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true, message: 'Người phối hợp không hợp lệ.' })
  collaboratorIds?: string[];

  @ApiPropertyOptional({ example: '2026-11-26' })
  @IsOptional()
  @Matches(YMD_PATTERN, { message: 'Ngày bắt đầu phải có dạng YYYY-MM-DD.' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-05' })
  @IsOptional()
  @Matches(YMD_PATTERN, { message: 'Hạn hoàn thành phải có dạng YYYY-MM-DD.' })
  dueDate?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Id tệp đã tải lên (/uploads)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true, message: 'Tệp đính kèm không hợp lệ.' })
  attachmentIds?: string[];
}

/** Trưởng ban / Phó ban giao nhiệm vụ (luồng từ trên xuống). */
export class CreateAssignedTaskDto extends TaskFieldsDto {
  @ApiProperty({ example: 'Xây dựng báo cáo tổng kết năm' })
  @IsString()
  @IsNotEmpty({ message: 'Nội dung nhiệm vụ không được để trống.' })
  @MaxLength(4000)
  @Transform(trim)
  content!: string;

  @ApiProperty({ enum: TASK_TYPES })
  @IsIn(TASK_TYPES, { message: 'Loại nhiệm vụ không hợp lệ.' })
  type!: TaskType;

  @ApiProperty({ enum: TASK_PRIORITIES })
  @IsIn(TASK_PRIORITIES, { message: 'Mức độ ưu tiên không hợp lệ.' })
  priority!: TaskPriority;

  @ApiProperty({ description: 'Id người chủ trì' })
  @IsMongoId({ message: 'Người chủ trì không hợp lệ.' })
  ownerId!: string;

  @ApiProperty({ example: '2026-12-05' })
  @Matches(YMD_PATTERN, { message: 'Hạn hoàn thành phải có dạng YYYY-MM-DD.' })
  declare dueDate: string;
}

/** Sửa nhiệm vụ được giao - người giao hoặc Trưởng ban. */
export class UpdateAssignedTaskDto extends TaskFieldsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Nội dung nhiệm vụ không được để trống.' })
  @MaxLength(4000)
  @Transform(trim)
  content?: string;

  @ApiPropertyOptional({ enum: TASK_TYPES })
  @IsOptional()
  @IsIn(TASK_TYPES, { message: 'Loại nhiệm vụ không hợp lệ.' })
  type?: TaskType;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES, { message: 'Mức độ ưu tiên không hợp lệ.' })
  priority?: TaskPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId({ message: 'Người chủ trì không hợp lệ.' })
  ownerId?: string;
}

/**
 * Bản tự khai (luồng từ dưới lên). Không có loại / mức độ: người duyệt đặt
 * (S3). `submit` = gửi luôn, không thì lưu nháp.
 */
export class SelfReportDto extends TaskFieldsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Transform(trim)
  content?: string;

  @ApiPropertyOptional({ description: 'true = việc đã làm xong (S9)' })
  @IsOptional()
  @IsBoolean()
  reportedDone?: boolean;

  @ApiPropertyOptional({ description: 'Kết quả - bắt buộc khi đã làm xong' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Transform(trim)
  result?: string;

  @ApiPropertyOptional({ description: 'true = gửi duyệt ngay' })
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class ApproveTaskDto {
  @ApiPropertyOptional({ enum: TASK_TYPES })
  @IsOptional()
  @IsIn(TASK_TYPES, { message: 'Loại nhiệm vụ không hợp lệ.' })
  type?: TaskType;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES, { message: 'Mức độ ưu tiên không hợp lệ.' })
  priority?: TaskPriority;

  @ApiPropertyOptional({
    enum: TASK_EVALUATIONS,
    description: 'Với việc đã làm xong',
  })
  @IsOptional()
  @IsIn(TASK_EVALUATIONS, { message: 'Mức đánh giá không hợp lệ.' })
  evaluation?: TaskEvaluation;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  note?: string;
}

export class ReturnTaskDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do trả lại.' })
  @MaxLength(2000)
  @Transform(trim)
  reason!: string;

  /** PREVIOUS = về Phó ban (chỉ ở bước Trưởng ban); START = về người lập (S7). */
  @ApiPropertyOptional({ enum: ['PREVIOUS', 'START'], default: 'START' })
  @IsOptional()
  @IsIn(['PREVIOUS', 'START'])
  to?: 'PREVIOUS' | 'START';
}

export class CancelTaskDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do huỷ.' })
  @MaxLength(2000)
  @Transform(trim)
  reason!: string;
}

/** Tệp kèm theo ý kiến / tiến độ / báo cáo - tệp đã tải lên qua /uploads. */
class WithAttachmentsDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsMongoId({ each: true, message: 'Tệp đính kèm không hợp lệ.' })
  attachmentIds?: string[];
}

/** Chủ trì (Phó ban) chuyển tiếp cho trợ lý mình phụ trách xử lý chính. */
export class ForwardTaskDto {
  @ApiProperty({ description: 'Id trợ lý xử lý chính' })
  @IsMongoId({ message: 'Người xử lý không hợp lệ.' })
  handlerId!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Thêm người phối hợp - trợ lý mình phụ trách',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true, message: 'Người phối hợp không hợp lệ.' })
  collaboratorIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  note?: string;
}

/** Người xử lý chính cập nhật tiến độ (C1). */
export class ProgressTaskDto extends WithAttachmentsDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsInt({ message: 'Tiến độ phải là số nguyên.' })
  @Min(0, { message: 'Tiến độ từ 0 đến 100%.' })
  @Max(100, { message: 'Tiến độ từ 0 đến 100%.' })
  progress!: number;

  @ApiProperty({ description: 'Nội dung đã làm' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi nội dung đã làm.' })
  @MaxLength(4000)
  @Transform(trim)
  note!: string;
}

/** Người xử lý chính báo cáo hoàn thành (C2). */
export class ReportDoneDto extends WithAttachmentsDto {
  @ApiProperty({ description: 'Kết quả thực hiện' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi kết quả thực hiện.' })
  @MaxLength(4000)
  @Transform(trim)
  result!: string;
}

/** Ý kiến trên dòng thời gian. */
export class CommentTaskDto extends WithAttachmentsDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập ý kiến.' })
  @MaxLength(4000)
  @Transform(trim)
  note!: string;
}

/** Người phối hợp xong phần việc của mình - ghi kết quả phần việc (tuỳ chọn). */
export class PartDoneDto extends WithAttachmentsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Transform(trim)
  note?: string;
}

/** Một công việc thành phần khi lưu danh sách (B3). Có `id` = sửa phần cũ. */
export class TaskPartInputDto {
  @ApiPropertyOptional({ description: 'Id phần đã có; bỏ trống = phần mới' })
  @IsOptional()
  @IsMongoId()
  id?: string;

  @ApiProperty({ example: 'Khảo sát yêu cầu' })
  @IsString()
  @IsNotEmpty({ message: 'Tên công việc thành phần không được để trống.' })
  @MaxLength(500)
  @Transform(trim)
  title!: string;

  @ApiProperty({ minimum: 0, maximum: 100, description: 'Trọng số %' })
  @Type(() => Number)
  @IsInt({ message: 'Trọng số phải là số nguyên.' })
  @Min(0)
  @Max(100)
  weight!: number;

  @ApiPropertyOptional({ example: 'Danh mục yêu cầu' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(trim)
  output?: string;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @Matches(YMD_PATTERN, { message: 'Hạn phải có dạng YYYY-MM-DD.' })
  dueDate?: string;
}

export class SaveTaskPartsDto {
  @ApiProperty({
    type: [TaskPartInputDto],
    description: 'Danh sách đầy đủ; tổng trọng số = 100 (hoặc rỗng để bỏ)',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TaskPartInputDto)
  parts!: TaskPartInputDto[];
}

/** Người xử lý chính cập nhật tiến độ một công việc thành phần. */
export class PartProgressDto extends WithAttachmentsDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @Type(() => Number)
  @IsInt({ message: 'Tiến độ phải là số nguyên.' })
  @Min(0, { message: 'Tiến độ từ 0 đến 100%.' })
  @Max(100, { message: 'Tiến độ từ 0 đến 100%.' })
  progress!: number;

  @ApiProperty({ description: 'Nội dung đã làm' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi nội dung đã làm.' })
  @MaxLength(4000)
  @Transform(trim)
  note!: string;
}

/** Chuyển sang chờ phối hợp: chờ ai, việc gì (B4). */
export class WaitingDto {
  @ApiProperty({ example: 'Chờ Tài chính gửi bảng đối chiếu số liệu chi' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng ghi đang chờ ai, việc gì.' })
  @MaxLength(2000)
  @Transform(trim)
  note!: string;
}

/** Người xử lý chính / chủ trì đề nghị gia hạn (C6). */
export class RequestExtensionDto {
  @ApiProperty({ example: '2026-12-20', description: 'Hạn mới đề nghị' })
  @Matches(YMD_PATTERN, { message: 'Hạn mới phải có dạng YYYY-MM-DD.' })
  dueDate!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nêu lý do gia hạn.' })
  @MaxLength(2000)
  @Transform(trim)
  reason!: string;
}

/** Trưởng ban duyệt gia hạn - được đặt hạn khác với hạn đề nghị. */
export class ApproveExtensionDto {
  @ApiPropertyOptional({
    example: '2026-12-20',
    description: 'Bỏ trống = theo hạn đề nghị',
  })
  @IsOptional()
  @Matches(YMD_PATTERN, { message: 'Hạn mới phải có dạng YYYY-MM-DD.' })
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  note?: string;
}

export class RejectExtensionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nêu lý do không đồng ý gia hạn.' })
  @MaxLength(2000)
  @Transform(trim)
  reason!: string;
}

export const TASK_VIEWS = ['mine', 'assigned', 'review', 'all'] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

export class TaskListQueryDto {
  @ApiPropertyOptional({ enum: TASK_VIEWS, default: 'mine' })
  @IsOptional()
  @IsIn(TASK_VIEWS)
  view?: TaskView;

  @ApiPropertyOptional({ enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: TaskStatus;

  @ApiPropertyOptional({
    enum: WORK_STATES,
    description: 'Tình trạng con - chỉ lọc việc đang thực hiện',
  })
  @IsOptional()
  @IsIn(WORK_STATES)
  workState?: WorkState;

  @ApiPropertyOptional({ description: 'Lọc theo lĩnh vực' })
  @IsOptional()
  @IsMongoId()
  fieldId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Transform(trim)
  q?: string;

  @ApiPropertyOptional({ enum: TASK_TYPES })
  @IsOptional()
  @IsIn(TASK_TYPES)
  type?: TaskType;

  @ApiPropertyOptional({ enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: TaskPriority;

  @ApiPropertyOptional({
    description: 'Người chủ trì hoặc đang xử lý chính',
  })
  @IsOptional()
  @IsMongoId()
  personId?: string;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Hạn từ ngày' })
  @IsOptional()
  @Matches(YMD_PATTERN)
  dueFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Hạn đến ngày' })
  @IsOptional()
  @Matches(YMD_PATTERN)
  dueTo?: string;

  @ApiPropertyOptional({
    description: 'true = chỉ việc chưa đóng đã quá hạn hiện hành',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional({
    description: 'true = chỉ việc có đề nghị gia hạn chờ duyệt',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  extensionPending?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
