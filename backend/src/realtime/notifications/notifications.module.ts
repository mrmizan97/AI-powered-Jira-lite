import { Module, Provider } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppRole } from '../../core/config/env.validation';
import { RealtimeModule } from '../realtime.module';
import { Notification } from './entities/notification.entity';
import { NOTIFY_QUEUE } from './notification-event';
import { NotificationsController } from './notifications.controller';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';

// The delivery processor only runs on a node that plays the worker role; the
// service (producer + reads) runs everywhere. APP_ROLE is set before the process
// starts, so reading it at module definition is safe.
const providers: Provider[] = [NotificationsService];
if ((process.env.APP_ROLE ?? AppRole.All) !== AppRole.Api) {
  providers.push(NotificationsProcessor);
}

/**
 * Notifications (SRS: FR-RT-6). Exports NotificationsService so producers (issue
 * assignment/status, comment mentions) can enqueue. RealtimeModule provides the
 * broadcaster the processor uses to push live.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Notification]),
    BullModule.registerQueue({ name: NOTIFY_QUEUE }),
    RealtimeModule,
  ],
  controllers: [NotificationsController],
  providers,
  exports: [NotificationsService],
})
export class NotificationsModule {}
