import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { NotificationType } from '../notification-event';

/**
 * A delivered notification (SRS: FR-RT-6). Persisted so it survives a missed
 * live push and can be listed/marked read later. `event_id` is unique so the
 * delivery job is idempotent (NFR-REL-2).
 */
@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('uq_notification_event_id', { unique: true })
  @Column({ name: 'event_id' })
  eventId!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  /** Recipient user id. */
  @Index()
  @Column({ name: 'recipient_id', type: 'uuid' })
  recipientId!: string;

  /** User who caused the notification, or null for system events. */
  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({ type: 'varchar' })
  type!: NotificationType;

  @Column({ name: 'issue_id', type: 'uuid', nullable: true })
  issueId!: string | null;

  @Column({ type: 'text' })
  message!: string;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
