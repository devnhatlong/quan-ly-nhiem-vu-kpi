import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
} from 'class-validator';

import { YMD_PATTERN } from '@/modules/tasks/task.constants';
import { PLAN_LEVELS, type PlanLevel } from '../plan-period';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class PlanListQueryDto {
  @ApiPropertyOptional({ enum: PLAN_LEVELS })
  @IsOptional()
  @IsIn(PLAN_LEVELS)
  level?: PlanLevel;

  @ApiPropertyOptional({ example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class CreatePlanDto {
  @ApiProperty({ enum: PLAN_LEVELS })
  @IsIn(PLAN_LEVELS, { message: 'Cấp kế hoạch không hợp lệ.' })
  level!: PlanLevel;

  @ApiProperty({ example: 2026 })
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty({ description: 'Quý 1–4, tháng 1–12, tuần ISO; năm: 0' })
  @IsInt()
  @Min(0)
  @Max(53)
  period!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Transform(trim)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  basis?: string;
}

export class UpdatePlanDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Tên kế hoạch không được để trống.' })
  @MaxLength(300)
  @Transform(trim)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  basis?: string;
}

export class PlanItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Nội dung không được để trống.' })
  @MaxLength(1000)
  @Transform(trim)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Transform(trim)
  output?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  basis?: string;

  @ApiPropertyOptional({ description: 'null để bỏ người chủ trì' })
  @IsOptional()
  @IsMongoId({ message: 'Người chủ trì không hợp lệ.' })
  ownerId?: string | null;

  @ApiPropertyOptional({ description: 'Lĩnh vực; null để bỏ' })
  @IsOptional()
  @IsMongoId({ message: 'Lĩnh vực không hợp lệ.' })
  fieldId?: string | null;

  @ApiPropertyOptional({ description: 'null để bỏ hạn' })
  @IsOptional()
  @Matches(YMD_PATTERN, { message: 'Hạn phải có dạng YYYY-MM-DD.' })
  dueDate?: string | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  weight?: number;

  @ApiPropertyOptional({ enum: ['MANUAL', 'UPPER'] })
  @IsOptional()
  @IsIn(['MANUAL', 'UPPER'])
  origin?: 'MANUAL' | 'UPPER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  note?: string;
}

export class LinkTaskDto {
  @ApiProperty()
  @IsMongoId({ message: 'Nhiệm vụ không hợp lệ.' })
  taskId!: string;
}

/** Chọn từ danh sách đề xuất (kế thừa / chuyển tiếp / nhiệm vụ). */
export class ImportPlanItemsDto {
  @ApiPropertyOptional({ type: [String], description: 'Nội dung kỳ trên' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  upper?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Nội dung tồn kỳ trước' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  carry?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Id nhiệm vụ' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true })
  tasks?: string[];
}
