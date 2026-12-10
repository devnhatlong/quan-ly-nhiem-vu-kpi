import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { Permission } from '@/common/enums/permission.enum';
import {
  PermissionEntity,
  PermissionDocument,
} from './schemas/permission.schema';
import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';
import { PaginationQueryDto } from '@/common/dto/pagination-query.dto';
import { buildPaginatedResponse } from '@/common/utils/pagination.util';

const SYSTEM_PERMISSIONS: Array<{
  code: string;
  name: string;
  module: string;
  sortOrder: number;
  description?: string;
}> = [
  {
    code: Permission.USER_VIEW,
    name: 'Người dùng - xem',
    module: 'user',
    sortOrder: 10,
    description: 'Menu Tổ chức › Người dùng: xem danh sách và chi tiết',
  },
  {
    code: Permission.USER_MANAGE,
    name: 'Người dùng - thêm, sửa, xoá',
    module: 'user',
    sortOrder: 20,
    description: 'Thêm, sửa, xoá, import người dùng',
  },
  {
    code: Permission.DEPARTMENT_VIEW,
    name: 'Đơn vị - xem',
    module: 'department',
    sortOrder: 30,
    description: 'Menu Tổ chức › Đơn vị: xem cây đơn vị',
  },
  {
    code: Permission.DEPARTMENT_MANAGE,
    name: 'Đơn vị - thêm, sửa, xoá',
    module: 'department',
    sortOrder: 40,
    description: 'Thêm, sửa, xoá, import đơn vị',
  },
  {
    code: Permission.ROLE_ASSIGN,
    name: 'Vai trò & Quyền',
    module: 'role',
    sortOrder: 50,
    description: 'Menu Tổ chức › Vai trò, Quyền: quản lý vai trò và gán quyền',
  },
  {
    code: Permission.SUPERVISION_MANAGE,
    name: 'Phân công phụ trách',
    module: 'supervision',
    sortOrder: 60,
    description:
      'Menu Tổ chức › Phân công phụ trách: chọn Phó ban phụ trách từng trợ lý',
  },
  {
    code: Permission.TASK_VIEW,
    name: 'Nhiệm vụ - xem',
    module: 'task',
    sortOrder: 70,
    description: 'Menu Nhiệm vụ: xem nhiệm vụ trong phạm vi của mình',
  },
  {
    code: Permission.TASK_ASSIGN,
    name: 'Nhiệm vụ - giao việc',
    module: 'task',
    sortOrder: 75,
    description:
      'Giao nhiệm vụ cho Phó ban / trợ lý (Phó ban: chỉ trợ lý mình phụ trách)',
  },
  {
    code: Permission.TASK_SELF_REPORT,
    name: 'Nhiệm vụ - tự khai gửi lên',
    module: 'task',
    sortOrder: 80,
    description:
      'Lập bản tự khai nhiệm vụ phát sinh / việc đã làm, gửi cấp trên duyệt',
  },
  {
    code: Permission.TASK_REVIEW,
    name: 'Nhiệm vụ - duyệt',
    module: 'task',
    sortOrder: 85,
    description: 'Duyệt, trả lại bản gửi lên (Phó ban bước 1, Trưởng ban chốt)',
  },
  {
    code: Permission.PLAN_VIEW,
    name: 'Kế hoạch - xem',
    module: 'plan',
    sortOrder: 90,
    description: 'Menu Kế hoạch: xem kế hoạch năm / quý / tháng / tuần của Ban',
  },
  {
    code: Permission.PLAN_MANAGE,
    name: 'Kế hoạch - lập, sửa',
    module: 'plan',
    sortOrder: 95,
    description:
      'Lập kế hoạch, kế thừa từ kỳ trên, gắn nhiệm vụ (ban hành: Trưởng ban)',
  },
  {
    code: Permission.DOSSIER_VIEW,
    name: 'Hồ sơ chuyên ngành - xem',
    module: 'dossier',
    sortOrder: 100,
    description:
      'Menu Hồ sơ chuyên ngành: huấn luyện, hội thi, ATVSLĐ, CVĐ50, xe máy, kho trạm, đề tài, khắc phục',
  },
  {
    code: Permission.DOSSIER_MANAGE,
    name: 'Hồ sơ chuyên ngành - lập, đóng',
    module: 'dossier',
    sortOrder: 105,
    description:
      'Lập, đóng / mở lại hồ sơ (người phụ trách hồ sơ tự cập nhật nội dung)',
  },
  {
    code: Permission.CATALOG_MANAGE,
    name: 'Danh mục dùng chung',
    module: 'system',
    sortOrder: 120,
    description: 'Menu Tổ chức › Danh mục: lĩnh vực công tác',
  },
  {
    code: Permission.SYSTEM_CONFIG,
    name: 'Cấu hình hệ thống',
    module: 'system',
    sortOrder: 130,
    description: 'Sửa danh mục quyền và cấu hình hệ thống',
  },
];

@Injectable()
export class PermissionsService implements OnModuleInit {
  constructor(
    @InjectModel(PermissionEntity.name)
    private readonly permissionModel: Model<PermissionDocument>,
  ) {}

  async onModuleInit() {
    await this.seedSystemPermissions();
  }

  async create(dto: CreatePermissionDto) {
    const code = this.normalizeCode(dto.code);
    const exists = await this.permissionModel.findOne({ code });
    if (exists) {
      throw new BadRequestException('Mã quyền đã tồn tại.');
    }

    const permission = await this.permissionModel.create({
      code,
      name: dto.name.trim(),
      description: dto.description?.trim(),
      module: this.normalizeModule(dto.module, code),
      sortOrder: dto.sortOrder ?? 0,
      isSystem: false,
      isActive: dto.isActive ?? true,
    });

    return {
      message: 'Tạo quyền thành công.',
      data: permission,
    };
  }

  async findAll(query: PaginationQueryDto = new PaginationQueryDto()) {
    const filter: Record<string, unknown> = {};
    if (query.q) {
      const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { code: regex },
        { name: regex },
        { module: regex },
        { description: regex },
      ];
    }

    const sort = {
      sortOrder: 1 as const,
      module: 1 as const,
      code: 1 as const,
    };

    if (query.all) {
      const data = await this.permissionModel.find(filter).sort(sort);
      return buildPaginatedResponse(data, data.length, 1, data.length || 1);
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.permissionModel.find(filter).sort(sort).skip(skip).limit(limit),
      this.permissionModel.countDocuments(filter),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  async findActiveCodes(): Promise<string[]> {
    const rows = await this.permissionModel
      .find({ isActive: true })
      .select('code')
      .lean();
    return rows.map((row) => row.code);
  }

  async assertCodesExist(codes: string[]) {
    if (!codes.length) return;

    const unique = [...new Set(codes.map((c) => this.normalizeCode(c)))];
    const found = await this.permissionModel
      .find({ code: { $in: unique }, isActive: true })
      .select('code')
      .lean();

    const foundSet = new Set(found.map((row) => row.code));
    const missing = unique.filter((code) => !foundSet.has(code));
    if (missing.length) {
      throw new BadRequestException(
        `Quyền không hợp lệ hoặc đã ngừng: ${missing.join(', ')}`,
      );
    }
  }

  async findOne(id: string) {
    return this.requirePermission(id);
  }

  async update(id: string, dto: UpdatePermissionDto) {
    const permission = await this.requirePermission(id);

    if (dto.code !== undefined) {
      const code = this.normalizeCode(dto.code);
      const exists = await this.permissionModel.findOne({
        code,
        _id: { $ne: permission._id },
      });
      if (exists) {
        throw new BadRequestException('Mã quyền đã tồn tại.');
      }
      permission.code = code;
    }

    if (dto.name !== undefined) {
      permission.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      permission.description = dto.description.trim();
    }
    if (dto.module !== undefined) {
      permission.module = this.normalizeModule(dto.module, permission.code);
    }
    if (dto.sortOrder !== undefined) {
      permission.sortOrder = dto.sortOrder;
    }
    if (dto.isActive !== undefined) {
      permission.isActive = dto.isActive;
    }

    await permission.save();

    return {
      message: 'Cập nhật quyền thành công.',
      data: permission,
    };
  }

  async remove(id: string) {
    const permission = await this.requirePermission(id);
    if (permission.isSystem) {
      throw new BadRequestException('Không thể xóa quyền hệ thống.');
    }

    await permission.deleteOne();

    return { message: 'Xóa quyền thành công.' };
  }

  async seedSystemPermissions() {
    for (const item of SYSTEM_PERMISSIONS) {
      await this.permissionModel.updateOne(
        { code: item.code },
        {
          $setOnInsert: {
            code: item.code,
            module: item.module,
            isSystem: true,
            isActive: true,
          },
          // Tên / mô tả của quyền hệ thống đi theo mã trong code - đổi ở đây
          // là DB đổi theo lúc khởi động, để nhãn luôn khớp tên menu.
          $set: {
            name: item.name,
            description: item.description,
            sortOrder: item.sortOrder,
          },
        },
        { upsert: true },
      );
    }
  }

  private normalizeCode(code: string) {
    return code.trim().toLowerCase();
  }

  private normalizeModule(module: string | undefined, code: string) {
    const value = module?.trim().toLowerCase();
    if (value) return value;
    const [prefix] = code.split('.');
    return prefix || 'general';
  }

  private async requirePermission(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy quyền.');
    }

    const permission = await this.permissionModel.findById(id);
    if (!permission) {
      throw new NotFoundException('Không tìm thấy quyền.');
    }

    return permission;
  }
}
