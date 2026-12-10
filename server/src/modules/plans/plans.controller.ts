import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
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
  CreatePlanDto,
  ImportPlanItemsDto,
  LinkTaskDto,
  PlanItemDto,
  PlanListQueryDto,
  UpdatePlanDto,
} from './dto/plan.dto';
import { PlansService } from './plans.service';

@ApiTags('Plans (Kế hoạch)')
@ApiBearerAuth()
@UseGuards(JwtGuard, PermissionsGuard)
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @ApiOperation({ summary: 'Kế hoạch của Ban trong một năm (kèm tiến độ)' })
  @Permissions(Permission.PLAN_VIEW)
  @Get()
  list(@CurrentUser() user: JwtPayloadUser, @Query() query: PlanListQueryDto) {
    return this.plans.list(user, query);
  }

  @ApiOperation({ summary: 'Người chọn làm chủ trì nội dung kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Get('owners')
  owners(@CurrentUser() user: JwtPayloadUser) {
    return this.plans.owners(user);
  }

  @ApiOperation({ summary: 'Nội dung kế hoạch có gắn nhiệm vụ này' })
  @Permissions(Permission.PLAN_VIEW)
  @Get('by-task/:taskId')
  byTask(@CurrentUser() user: JwtPayloadUser, @Param('taskId') taskId: string) {
    return this.plans.byTask(user, taskId);
  }

  @ApiOperation({
    summary: 'Chi tiết kế hoạch: nội dung, tiến độ, kỳ trên / dưới',
  })
  @Permissions(Permission.PLAN_VIEW)
  @Get(':id')
  detail(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.plans.detail(user, id);
  }

  @ApiOperation({ summary: 'Tạo kế hoạch một kỳ' })
  @Permissions(Permission.PLAN_MANAGE)
  @Post()
  create(@CurrentUser() user: JwtPayloadUser, @Body() dto: CreatePlanDto) {
    return this.plans.create(user, dto);
  }

  @ApiOperation({ summary: 'Sửa tên / căn cứ kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return this.plans.update(user, id, dto);
  }

  @ApiOperation({ summary: 'Trưởng ban ban hành kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Post(':id/issue')
  issue(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.plans.issue(user, id);
  }

  @ApiOperation({
    summary: 'Đề xuất: kế thừa kỳ trên, tồn kỳ trước, nhiệm vụ đến hạn',
  })
  @Permissions(Permission.PLAN_MANAGE)
  @Get(':id/suggestions')
  suggestions(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.plans.suggestions(user, id);
  }

  @ApiOperation({ summary: 'Đưa các mục đã chọn trong đề xuất vào kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Post(':id/import')
  import(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ImportPlanItemsDto,
  ) {
    return this.plans.importItems(user, id, dto);
  }

  @ApiOperation({ summary: 'Thêm nội dung kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Post(':id/items')
  addItem(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: PlanItemDto,
  ) {
    return this.plans.addItem(user, id, dto);
  }

  @ApiOperation({ summary: 'Sửa nội dung kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Patch(':id/items/:itemId')
  updateItem(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: PlanItemDto,
  ) {
    return this.plans.updateItem(user, id, itemId, dto);
  }

  @ApiOperation({ summary: 'Xoá nội dung (chưa kế thừa / chuyển đi đâu)' })
  @Permissions(Permission.PLAN_MANAGE)
  @Delete(':id/items/:itemId')
  removeItem(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ) {
    return this.plans.removeItem(user, id, itemId);
  }

  @ApiOperation({ summary: 'Gắn nhiệm vụ vào nội dung kế hoạch' })
  @Permissions(Permission.PLAN_MANAGE)
  @Post(':id/items/:itemId/tasks')
  linkTask(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: LinkTaskDto,
  ) {
    return this.plans.linkTask(user, id, itemId, dto);
  }

  @ApiOperation({ summary: 'Bỏ gắn nhiệm vụ' })
  @Permissions(Permission.PLAN_MANAGE)
  @Delete(':id/items/:itemId/tasks/:taskId')
  unlinkTask(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Param('taskId') taskId: string,
  ) {
    return this.plans.unlinkTask(user, id, itemId, taskId);
  }
}
