import { Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job } from 'bullmq';
import { QueryFailedError, Repository } from 'typeorm';
import { NotificationBroadcaster } from '../notification.broadcaster';
import { Notification } from './entities/notification.entity';
import { NOTIFY_QUEUE, NotifyEvent } from './notification-event';

const UNIQUE_VIOLATION = '23505';

/**
 * Delivers a notification (SRS: FR-RT-6, NFR-REL-2): persist it, then push it
 * live to the recipient. Idempotent — a duplicate event_id is a no-op against
 * the unique index. The live push is best-effort; the row remains for the next
 * fetch if the user is offline.
 */
@Processor(NOTIFY_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    @InjectRepository(Notification)
    private readonly repo: Repository<Notification>,
    private readonly broadcaster: NotificationBroadcaster,
  ) {
    super();
  }

  async process(job: Job<NotifyEvent>): Promise<void> {
    const e = job.data;
    let saved: Notification;
    try {
      saved = await this.repo.save(
        this.repo.create({
          eventId: e.eventId,
          orgId: e.orgId,
          recipientId: e.recipientId,
          actorId: e.actorId ?? null,
          type: e.type,
          issueId: e.issueId ?? null,
          message: e.message,
        }),
      );
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err.driverError as { code?: string } | undefined)?.code ===
          UNIQUE_VIOLATION
      ) {
        this.logger.debug(`Notification ${e.eventId} already delivered; skipping`);
        return;
      }
      throw err;
    }
    this.broadcaster.emitToUser(e.orgId, e.recipientId, saved);
  }
}
