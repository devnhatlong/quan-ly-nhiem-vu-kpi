import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, Permissions } from '@/common/decorators';
import { Permission } from '@/common/enums/permission.enum';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import type { JwtPayloadUser } from '@/common/interfaces/jwt-payload-user.interface';
import { JwtGuard } from '../auth/guards/jwt.guard';
import {
  CloseDossierDto,
  CreateDossierDto,
  DossierListQueryDto,
  DossierTaskDto,
  SaveChecksDto,
  SaveMilestonesDto,
  UpdateDossierDto,
} from './dto/dossier.dto';
import { DossiersService } from './dossiers.service';

/**
 * Hồ sơ chuyên ngành (D4). Xem: cả Ban. Lập / đóng: Trưởng ban, Phó ban.
 * Cập nhật nội dung: thêm người phụ trách hồ sơ - service tự kiểm.
 */
@ApiTags('Dossiers (Hồ sơ chuyên ngành)')
@ApiBearerAuth()
@UseGuards(JwtGuard, PermissionsGuard)
@Permissions(Permission.DOSSIER_VIEW)
@Controller('dossiers')
export class DossiersController {
  constructor(private readonly dossiers: DossiersService) {}

  @ApiOperation({ summary: 'Danh mục phân hệ và thuộc tính riêng' })
  @Get('kinds')
  kinds() {
    return this.dossiers.kinds();
  }

  @ApiOperation({ summary: 'Số hồ sơ đang mở / có hạn quá theo phân hệ' })
  @Get('summary')
  summary(@CurrentUser() user: JwtPayloadUser) {
    return this.dossiers.summary(user);
  }

  @ApiOperation({ summary: 'Hồ sơ có gắn nhiệm vụ này' })
  @Get('by-task/:taskId')
  byTask(@CurrentUser() user: JwtPayloadUser, @Param('taskId') taskId: string) {
    return this.dossiers.byTask(user, taskId);
  }

  @ApiOperation({ summary: 'Danh sách hồ sơ' })
  @Get()
  list(
    @CurrentUser() user: JwtPayloadUser,
    @Query() query: DossierListQueryDto,
  ) {
    return this.dossiers.list(user, query);
  }

  @ApiOperation({ summary: 'Chi tiết hồ sơ' })
  @Get(':id')
  detail(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.dossiers.detail(user, id);
  }

  @ApiOperation({ summary: 'Lập hồ sơ' })
  @Permissions(Permission.DOSSIER_MANAGE)
  @Post()
  create(@CurrentUser() user: JwtPayloadUser, @Body() dto: CreateDossierDto) {
    return this.dossiers.create(user, dto);
  }

  @ApiOperation({ summary: 'Sửa thông tin, thuộc tính riêng, tệp minh chứng' })
  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: UpdateDossierDto,
  ) {
    return this.dossiers.update(user, id, dto);
  }

  @ApiOperation({ summary: 'Lưu danh sách mốc' })
  @Put(':id/milestones')
  milestones(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: SaveMilestonesDto,
  ) {
    return this.dossiers.saveMilestones(user, id, dto);
  }

  @ApiOperation({ summary: 'Lưu mục kiểm tra / tồn tại - khắc phục' })
  @Put(':id/checks')
  checks(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: SaveChecksDto,
  ) {
    return this.dossiers.saveChecks(user, id, dto);
  }

  @ApiOperation({ summary: 'Đóng hồ sơ (ghi kết luận)' })
  @Permissions(Permission.DOSSIER_MANAGE)
  @Post(':id/close')
  close(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: CloseDossierDto,
  ) {
    return this.dossiers.close(user, id, dto);
  }

  @ApiOperation({ summary: 'Mở lại hồ sơ' })
  @Permissions(Permission.DOSSIER_MANAGE)
  @Post(':id/reopen')
  reopen(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.dossiers.reopen(user, id);
  }

  @ApiOperation({ summary: 'Gắn nhiệm vụ vào hồ sơ' })
  @Post(':id/tasks')
  linkTask(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: DossierTaskDto,
  ) {
    return this.dossiers.linkTask(user, id, dto);
  }

  @ApiOperation({ summary: 'Bỏ gắn nhiệm vụ' })
  @Delete(':id/tasks/:taskId')
  unlinkTask(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ) {
    return this.dossiers.unlinkTask(user, id, taskId);
  }
}
