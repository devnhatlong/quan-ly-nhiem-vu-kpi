import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthsModule } from '../auth/auth.module';
import { DossiersModule } from '../dossiers/dossiers.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlansModule } from '../plans/plans.module';
import { RolesModule } from '../roles/roles.module';
import { TasksModule } from '../tasks/tasks.module';
import { UsersModule } from '../users/users.module';
import { DeadlineAlertsTask } from './deadline-alerts.task';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import {
  AlertSettings,
  AlertSettingsSchema,
} from './schemas/alert-settings.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AlertSettings.name, schema: AlertSettingsSchema },
    ]),
    TasksModule,
    PlansModule,
    DossiersModule,
    UsersModule,
    NotificationsModule,
    forwardRef(() => AuthsModule),
    // PermissionsGuard cần RolesService.
    forwardRef(() => RolesModule),
  ],
  controllers: [MonitoringController],
  providers: [MonitoringService, DeadlineAlertsTask],
})
export class MonitoringModule {}
