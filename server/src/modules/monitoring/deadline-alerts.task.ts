import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { MonitoringService } from './monitoring.service';

/**
 * Nhắc hạn chạy mỗi giờ và một lần lúc khởi động. Chạy lặp không gửi trùng
 * (khoá chống trùng theo nhiệm vụ / hạn / mốc), nên việc mới giao hay vừa đổi
 * hạn được nhắc trong vòng một giờ.
 */
@Injectable()
export class DeadlineAlertsTask implements OnApplicationBootstrap {
  private readonly logger = new Logger(DeadlineAlertsTask.name);
  private running = false;

  constructor(private readonly monitoring: MonitoringService) {}

  onApplicationBootstrap() {
    // Không chặn khởi động.
    setTimeout(() => void this.run(), 10_000);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async run() {
    if (this.running) return;
    this.running = true;
    try {
      await this.monitoring.runDeadlineAlerts();
    } catch (err) {
      this.logger.error(`Nhắc hạn lỗi: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
