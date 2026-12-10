import {
  Body,
  Controller,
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
  ApproveExtensionDto,
  ApproveTaskDto,
  CancelTaskDto,
  CommentTaskDto,
  CreateAssignedTaskDto,
  ForwardTaskDto,
  PartDoneDto,
  PartProgressDto,
  ProgressTaskDto,
  RejectExtensionDto,
  ReportDoneDto,
  RequestExtensionDto,
  ReturnTaskDto,
  SaveTaskPartsDto,
  WaitingDto,
  SelfReportDto,
  TaskListQueryDto,
  UpdateAssignedTaskDto,
} from './dto/task.dto';
import { TasksService } from './tasks.service';

/**
 * Mã quyền chỉ là cổng ngoài; phạm vi thật (Ban nào, trợ lý nào, bước duyệt
 * nào) kiểm trong TasksService theo dữ liệu.
 */
@ApiTags('Tasks (Nhiệm vụ)')
@ApiBearerAuth()
@UseGuards(JwtGuard, PermissionsGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @ApiOperation({
    summary: 'Danh sách nhiệm vụ theo tab (mine / assigned / review / all)',
  })
  @Permissions(Permission.TASK_VIEW)
  @Get()
  list(@CurrentUser() user: JwtPayloadUser, @Query() query: TaskListQueryDto) {
    return this.tasks.list(user, query);
  }

  @ApiOperation({ summary: 'Số lượng từng tab' })
  @Permissions(Permission.TASK_VIEW)
  @Get('counts')
  counts(@CurrentUser() user: JwtPayloadUser) {
    return this.tasks.counts(user);
  }

  @ApiOperation({
    summary: 'Người chọn được làm chủ trì / phối hợp khi giao việc',
  })
  @Permissions(Permission.TASK_ASSIGN)
  @Get('people/assign')
  assignPeople(@CurrentUser() user: JwtPayloadUser) {
    return this.tasks.people(user, 'assign');
  }

  @ApiOperation({ summary: 'Người chọn được làm phối hợp khi tự khai' })
  @Permissions(Permission.TASK_SELF_REPORT)
  @Get('people/self-report')
  selfReportPeople(@CurrentUser() user: JwtPayloadUser) {
    return this.tasks.people(user, 'self-report');
  }

  @ApiOperation({
    summary: 'Trợ lý chọn được làm người xử lý chính khi chuyển tiếp',
  })
  @Permissions(Permission.TASK_ASSIGN)
  @Get('people/forward')
  forwardPeople(@CurrentUser() user: JwtPayloadUser) {
    return this.tasks.people(user, 'forward');
  }

  @ApiOperation({ summary: 'Chi tiết + lịch sử + các thao tác được phép' })
  @Permissions(Permission.TASK_VIEW)
  @Get(':id')
  detail(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.tasks.detail(user, id);
  }

  @ApiOperation({ summary: 'Giao nhiệm vụ (Trưởng ban, Phó ban)' })
  @Permissions(Permission.TASK_ASSIGN)
  @Post()
  create(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateAssignedTaskDto,
  ) {
    return this.tasks.createAssigned(user, dto);
  }

  @ApiOperation({ summary: 'Sửa nhiệm vụ được giao (người giao, Trưởng ban)' })
  @Permissions(Permission.TASK_ASSIGN)
  @Patch(':id')
  update(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: UpdateAssignedTaskDto,
  ) {
    return this.tasks.updateAssigned(user, id, dto);
  }

  @ApiOperation({
    summary: 'Lập bản tự khai (nháp, hoặc gửi luôn khi submit=true)',
  })
  @Permissions(Permission.TASK_SELF_REPORT)
  @Post('self-reports')
  createSelfReport(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: SelfReportDto,
  ) {
    return this.tasks.createSelfReport(user, dto);
  }

  @ApiOperation({ summary: 'Sửa bản tự khai khi còn nháp / bị trả lại' })
  @Permissions(Permission.TASK_SELF_REPORT)
  @Patch('self-reports/:id')
  updateSelfReport(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: SelfReportDto,
  ) {
    return this.tasks.updateSelfReport(user, id, dto);
  }

  @ApiOperation({ summary: 'Gửi bản tự khai lên duyệt' })
  @Permissions(Permission.TASK_SELF_REPORT)
  @Post(':id/submit')
  submit(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.tasks.submit(user, id);
  }

  @ApiOperation({
    summary: 'Duyệt bước hiện tại (Phó ban bước 1, Trưởng ban chốt)',
  })
  @Permissions(Permission.TASK_REVIEW)
  @Post(':id/approve')
  approve(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ApproveTaskDto,
  ) {
    return this.tasks.approve(user, id, dto);
  }

  @ApiOperation({
    summary: 'Trả lại kèm lý do (về bước trước hoặc về người lập)',
  })
  @Permissions(Permission.TASK_REVIEW)
  @Post(':id/return')
  returnTask(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ReturnTaskDto,
  ) {
    return this.tasks.returnTask(user, id, dto);
  }

  @ApiOperation({
    summary: 'Chủ trì (Phó ban) chuyển tiếp cho trợ lý xử lý chính',
  })
  @Permissions(Permission.TASK_ASSIGN)
  @Post(':id/forward')
  forward(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ForwardTaskDto,
  ) {
    return this.tasks.forward(user, id, dto);
  }

  @ApiOperation({ summary: 'Chủ trì thu hồi quyền xử lý chính' })
  @Permissions(Permission.TASK_ASSIGN)
  @Post(':id/recall')
  recall(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.tasks.recall(user, id);
  }

  @ApiOperation({ summary: 'Người xử lý chính cập nhật tiến độ' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/progress')
  progress(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ProgressTaskDto,
  ) {
    return this.tasks.updateProgress(user, id, dto);
  }

  @ApiOperation({ summary: 'Người xử lý chính báo cáo hoàn thành' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/report')
  report(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ReportDoneDto,
  ) {
    return this.tasks.reportDone(user, id, dto);
  }

  @ApiOperation({ summary: 'Cho ý kiến trên dòng thời gian' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/comments')
  comment(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: CommentTaskDto,
  ) {
    return this.tasks.comment(user, id, dto);
  }

  @ApiOperation({
    summary: 'Người phối hợp đánh dấu xong phần việc của mình',
  })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/part-done')
  partDone(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: PartDoneDto,
  ) {
    return this.tasks.markPart(user, id, true, dto);
  }

  @ApiOperation({ summary: 'Người phối hợp bỏ đánh dấu xong' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/part-undone')
  partUndone(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.tasks.markPart(user, id, false, null);
  }

  @ApiOperation({
    summary: 'Lưu danh sách công việc thành phần (tổng trọng số 100%)',
  })
  @Permissions(Permission.TASK_VIEW)
  @Put(':id/parts')
  saveParts(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: SaveTaskPartsDto,
  ) {
    return this.tasks.saveParts(user, id, dto);
  }

  @ApiOperation({ summary: 'Người xử lý chính cập nhật tiến độ một phần' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/parts/:partId/progress')
  partProgress(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('partId') partId: string,
    @Body() dto: PartProgressDto,
  ) {
    return this.tasks.updatePartProgress(user, id, partId, dto);
  }

  @ApiOperation({ summary: 'Người giao / Trưởng ban xác nhận một phần xong' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/parts/:partId/confirm')
  confirmPart(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('partId') partId: string,
  ) {
    return this.tasks.confirmPart(user, id, partId, true);
  }

  @ApiOperation({ summary: 'Bỏ xác nhận một phần' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/parts/:partId/unconfirm')
  unconfirmPart(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Param('partId') partId: string,
  ) {
    return this.tasks.confirmPart(user, id, partId, false);
  }

  @ApiOperation({ summary: 'Người xử lý chính báo đang chờ phối hợp' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/waiting')
  setWaiting(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: WaitingDto,
  ) {
    return this.tasks.setWaiting(user, id, dto);
  }

  @ApiOperation({ summary: 'Hết chờ phối hợp, tiếp tục thực hiện' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/resume')
  resume(@CurrentUser() user: JwtPayloadUser, @Param('id') id: string) {
    return this.tasks.resumeWork(user, id);
  }

  @ApiOperation({
    summary: 'Người xử lý chính / chủ trì đề nghị gia hạn (C6)',
  })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/extension')
  requestExtension(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: RequestExtensionDto,
  ) {
    return this.tasks.requestExtension(user, id, dto);
  }

  @ApiOperation({ summary: 'Trưởng ban duyệt gia hạn' })
  @Permissions(Permission.TASK_REVIEW)
  @Post(':id/extension/approve')
  approveExtension(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: ApproveExtensionDto,
  ) {
    return this.tasks.approveExtension(user, id, dto);
  }

  @ApiOperation({ summary: 'Trưởng ban không đồng ý gia hạn' })
  @Permissions(Permission.TASK_REVIEW)
  @Post(':id/extension/reject')
  rejectExtension(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: RejectExtensionDto,
  ) {
    return this.tasks.rejectExtension(user, id, dto);
  }

  @ApiOperation({ summary: 'Huỷ kèm lý do (không bao giờ xoá)' })
  @Permissions(Permission.TASK_VIEW)
  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') id: string,
    @Body() dto: CancelTaskDto,
  ) {
    return this.tasks.cancel(user, id, dto);
  }
}
