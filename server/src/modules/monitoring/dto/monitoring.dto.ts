import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

import {
  TASK_TYPES,
  YMD_PATTERN,
  type TaskType,
} from '@/modules/tasks/task.constants';

export class DashboardQueryDto {
  @ApiPropertyOptional({ example: '2026-10-01', description: 'Hạn từ ngày' })
  @IsOptional()
  @Matches(YMD_PATTERN)
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Hạn đến ngày' })
  @IsOptional()
  @Matches(YMD_PATTERN)
  to?: string;

  @ApiPropertyOptional({ description: 'Người chủ trì / xử lý / phối hợp' })
  @IsOptional()
  @IsMongoId()
  personId?: string;

  @ApiPropertyOptional({ description: 'Lĩnh vực' })
  @IsOptional()
  @IsMongoId()
  fieldId?: string;

  @ApiPropertyOptional({ enum: TASK_TYPES })
  @IsOptional()
  @IsIn(TASK_TYPES)
  type?: TaskType;
}

export class UpdateAlertSettingsDto {
  @ApiPropertyOptional({ type: [Number], example: [5, 2] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(60, { each: true })
  thresholds?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dueToday?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  overdueRepeatDays?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 60 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  dueSoonDays?: number;
}
