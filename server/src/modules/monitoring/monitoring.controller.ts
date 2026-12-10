import { Body, Controller, Get, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, Permissions } from '@/common/decorators';
import { Permission } from '@/common/enums/permission.enum';
import { PermissionsGuard } from '@/common/guards/permissions.guard';
import type { JwtPayloadUser } from '@/common/interfaces/jwt-payload-user.interface';
import { JwtGuard } from '../auth/guards/jwt.guard';
import {
  DashboardQueryDto,
  UpdateAlertSettingsDto,
} from './dto/monitoring.dto';
import { MonitoringService } from './monitoring.service';

@ApiTags('Monitoring (Điều hành, cảnh báo)')
@ApiBearerAuth()
@UseGuards(JwtGuard, PermissionsGuard)
@Controller('monitoring')
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @ApiOperation({ summary: 'Màn hình điều hành theo phạm vi xem của mình' })
  @Permissions(Permission.TASK_VIEW)
  @Get('dashboard')
  dashboard(
    @CurrentUser() user: JwtPayloadUser,
    @Query() query: DashboardQueryDto,
  ) {
    return this.monitoring.dashboard(user, query);
  }

  @ApiOperation({ summary: 'Ngưỡng cảnh báo / nhắc hạn của Ban' })
  @Permissions(Permission.TASK_VIEW)
  @Get('alert-settings')
  settings(@CurrentUser() user: JwtPayloadUser) {
    return this.monitoring.getSettings(user);
  }

  @ApiOperation({ summary: 'Trưởng ban chỉnh ngưỡng cảnh báo' })
  @Permissions(Permission.TASK_REVIEW)
  @Put('alert-settings')
  updateSettings(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: UpdateAlertSettingsDto,
  ) {
    return this.monitoring.updateSettings(user, dto);
  }
}
