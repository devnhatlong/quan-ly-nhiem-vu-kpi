import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthsModule } from '../auth/auth.module';
import { FieldsModule } from '../fields/fields.module';
import { RolesModule } from '../roles/roles.module';
import { TasksModule } from '../tasks/tasks.module';
import { UsersModule } from '../users/users.module';
import { DossiersController } from './dossiers.controller';
import { DossiersService } from './dossiers.service';
import { Dossier, DossierSchema } from './schemas/dossier.schema';

/** Hồ sơ chuyên ngành - phân hệ 07–14 của đề cương bổ sung (D4). */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Dossier.name, schema: DossierSchema }]),
    TasksModule,
    UsersModule,
    FieldsModule,
    forwardRef(() => AuthsModule),
    // PermissionsGuard cần RolesService.
    forwardRef(() => RolesModule),
  ],
  controllers: [DossiersController],
  providers: [DossiersService],
  exports: [DossiersService],
})
export class DossiersModule {}
