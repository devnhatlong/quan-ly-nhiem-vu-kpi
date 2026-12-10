import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { YMD_PATTERN } from '@/modules/tasks/task.constants';
import { DOSSIER_KINDS, type DossierKind } from '../dossier-kinds';
import {
  CHECK_RESULTS,
  DOSSIER_STATUSES,
  type CheckResult,
  type DossierStatus,
} from '../schemas/dossier.schema';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToNull = ({ value }: { value: unknown }) =>
  value === '' ? null : value;

export class DossierListQueryDto {
  @ApiPropertyOptional({ enum: DOSSIER_KINDS })
  @IsOptional()
  @IsIn(DOSSIER_KINDS)
  kind?: DossierKind;

  @ApiPropertyOptional({ enum: DOSSIER_STATUSES })
  @IsOptional()
  @IsIn(DOSSIER_STATUSES)
  status?: DossierStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Transform(trim)
  q?: string;
}

class DossierFieldsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Tên hồ sơ không được để trống.' })
  @MaxLength(300)
  @Transform(trim)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  @Transform(trim)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(trim)
  basis?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsMongoId()
  fieldId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsMongoId({ message: 'Người phụ trách không hợp lệ.' })
  ownerId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD_PATTERN, { message: 'Ngày bắt đầu phải có dạng YYYY-MM-DD.' })
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD_PATTERN, { message: 'Ngày kết thúc phải có dạng YYYY-MM-DD.' })
  endDate?: string | null;

  @ApiPropertyOptional({ description: 'Thuộc tính riêng của phân hệ' })
  @IsOptional()
  @IsObject()
  attrs?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsMongoId({ each: true })
  attachmentIds?: string[];
}

export class CreateDossierDto extends DossierFieldsDto {
  @ApiProperty({ enum: DOSSIER_KINDS })
  @IsIn(DOSSIER_KINDS, { message: 'Phân hệ không hợp lệ.' })
  kind!: DossierKind;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Tên hồ sơ không được để trống.' })
  @MaxLength(300)
  @Transform(trim)
  declare title: string;
}

export class UpdateDossierDto extends DossierFieldsDto {}

export class CloseDossierDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  @Transform(trim)
  conclusion?: string;
}

export class MilestoneDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  _id?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Tên mốc không được để trống.' })
  @MaxLength(300)
  @Transform(trim)
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD_PATTERN, { message: 'Hạn mốc phải có dạng YYYY-MM-DD.' })
  dueDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  done?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(trim)
  note?: string;
}

export class SaveMilestonesDto {
  @ApiProperty({ type: [MilestoneDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => MilestoneDto)
  milestones!: MilestoneDto[];
}

export class CheckDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  _id?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Nội dung kiểm tra không được để trống.' })
  @MaxLength(500)
  @Transform(trim)
  title!: string;

  @ApiPropertyOptional({ enum: CHECK_RESULTS })
  @IsOptional()
  @IsIn(CHECK_RESULTS)
  result?: CheckResult;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(trim)
  remedy?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD_PATTERN, { message: 'Hạn khắc phục phải có dạng YYYY-MM-DD.' })
  remedyDueDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD_PATTERN, { message: 'Ngày khắc phục phải có dạng YYYY-MM-DD.' })
  fixedDate?: string | null;
}

export class SaveChecksDto {
  @ApiProperty({ type: [CheckDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CheckDto)
  checks!: CheckDto[];
}

export class DossierTaskDto {
  @ApiProperty()
  @IsMongoId({ message: 'Nhiệm vụ không hợp lệ.' })
  taskId!: string;
}
