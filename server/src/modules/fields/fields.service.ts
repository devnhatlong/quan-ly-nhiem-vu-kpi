import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { CreateFieldDto, UpdateFieldDto } from './dto/field.dto';
import { DEFAULT_FIELDS, Field, FieldDocument } from './schemas/field.schema';

@Injectable()
export class FieldsService implements OnModuleInit {
  constructor(
    @InjectModel(Field.name) private readonly model: Model<FieldDocument>,
  ) {}

  /** CSDL trắng thì nạp danh mục mặc định; đã có dữ liệu thì không đụng. */
  async onModuleInit() {
    if (await this.model.estimatedDocumentCount()) return;
    await this.model.insertMany(
      DEFAULT_FIELDS.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10 })),
      { ordered: false },
    );
  }

  async list(includeInactive = false) {
    const rows = await this.model
      .find(includeInactive ? {} : { isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .lean();
    return {
      message: 'OK',
      data: rows.map((r) => ({
        _id: String(r._id),
        code: r.code,
        name: r.name,
        sortOrder: r.sortOrder,
        isActive: r.isActive,
      })),
    };
  }

  async create(dto: CreateFieldDto) {
    try {
      const doc = await this.model.create({
        code: dto.code,
        name: dto.name,
        sortOrder: dto.sortOrder ?? (await this.nextOrder()),
      });
      return { message: 'Đã thêm lĩnh vực.', data: { id: String(doc._id) } };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('Mã lĩnh vực đã tồn tại.');
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateFieldDto) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Không tìm thấy lĩnh vực.');
    }
    const res = await this.model.updateOne({ _id: id }, { $set: dto });
    if (!res.matchedCount)
      throw new NotFoundException('Không tìm thấy lĩnh vực.');
    return { message: 'Đã lưu lĩnh vực.', data: { id } };
  }

  /** Lĩnh vực hợp lệ để gắn mới (đang dùng). null = bỏ trống. */
  async assertUsable(id?: string | null): Promise<Types.ObjectId | null> {
    if (!id) return null;
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Lĩnh vực không hợp lệ.');
    }
    const ok = await this.model.exists({ _id: id, isActive: true });
    if (!ok)
      throw new BadRequestException(
        'Lĩnh vực không tồn tại hoặc đã ngừng dùng.',
      );
    return new Types.ObjectId(id);
  }

  /** Lĩnh vực đang dùng theo mã - null nếu không có / đã ngừng. */
  async idByCode(code: string): Promise<Types.ObjectId | null> {
    const row = await this.model
      .findOne({ code: code.toUpperCase(), isActive: true })
      .select('_id')
      .lean();
    return row?._id ?? null;
  }

  async nameOf(id?: Types.ObjectId | null) {
    if (!id) return '';
    return (await this.model.findById(id).select('name').lean())?.name ?? '';
  }

  private async nextOrder() {
    const last = await this.model.findOne().sort({ sortOrder: -1 }).lean();
    return (last?.sortOrder ?? 0) + 10;
  }
}
