import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NOTIFY_JOB, NOTIFY_QUEUE, NotifyEvent } from './notification-event';

/**
 * Creates and reads notifications (SRS: FR-RT-6). Delivery goes through the queue
 * (persist + live push happen in the processor) so producers never block on it;
 * reads are always scoped to the current user.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(NOTIFY_QUEUE) private readonly queue: Queue,
    @InjectRepository(Notification)
    private readonly repo: Repository<Notification>,
  ) {}

  /** Enqueue a notification for delivery (idempotent via the eventId jobId). */
  async notify(event: NotifyEvent): Promise<void> {
    // Don't notify someone about their own action.
    if (event.actorId && event.actorId === event.recipientId) return;
    const eventId = event.eventId ?? randomUUID();
    try {
      await this.queue.add(NOTIFY_JOB, { ...event, eventId }, { jobId: eventId });
    } catch (err) {
      this.logger.warn(`Failed to enqueue notification: ${(err as Error).message}`);
    }
  }

  list(orgId: string, userId: string, limit = 30): Promise<Notification[]> {
    return this.repo.find({
      where: { orgId, recipientId: userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  unreadCount(orgId: string, userId: string): Promise<number> {
    return this.repo.count({
      where: { orgId, recipientId: userId, readAt: IsNull() },
    });
  }

  async markRead(orgId: string, userId: string, id: string): Promise<Notification> {
    const found = await this.repo.findOne({
      where: { id, orgId, recipientId: userId },
    });
    if (!found) throw new NotFoundException('Notification not found');
    if (!found.readAt) {
      found.readAt = new Date();
      await this.repo.save(found);
    }
    return found;
  }

  async markAllRead(orgId: string, userId: string): Promise<void> {
    await this.repo.update(
      { orgId, recipientId: userId, readAt: IsNull() },
      { readAt: new Date() },
    );
  }
}
