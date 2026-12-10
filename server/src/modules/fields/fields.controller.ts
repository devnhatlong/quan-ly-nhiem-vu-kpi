import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '@/common/decorators';
import { Permission } from '@/common/enums/permission.enum';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { CreateFieldDto, UpdateFieldDto } from './dto/field.dto';
import { FieldsService } from './fields.service';

@ApiTags('Fields (Lĩnh vực)')
@ApiBearerAuth()
@UseGuards(JwtGuard, PermissionsGuard)
@Controller('fields')
export class FieldsController {
  constructor(private readonly fields: FieldsService) {}

  @ApiOperation({ summary: 'Danh mục lĩnh vực (ai đăng nhập cũng đọc được)' })
  @Get()
  list(@Query('all') all?: string) {
    return this.fields.list(all === '1' || all === 'true');
  }

  @ApiOperation({ summary: 'Thêm lĩnh vực' })
  @Permissions(Permission.CATALOG_MANAGE)
  @Post()
  create(@Body() dto: CreateFieldDto) {
    return this.fields.create(dto);
  }

  @ApiOperation({ summary: 'Sửa tên / thứ tự / ngừng dùng lĩnh vực' })
  @Permissions(Permission.CATALOG_MANAGE)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateFieldDto) {
    return this.fields.update(id, dto);
  }
}
