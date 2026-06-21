import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Platform-wide audit log (SRS: FR-PLAT-4). Append-only record of
 * security-relevant and agent actions, queryable by Admins. Distinct from the
 * per-issue activity trail (tracker/activity): this is cross-cutting and may
 * carry system events with no org.
 *
 * `eventId` is the idempotency key — the producer supplies a stable id and the
 * unique constraint makes the write safe to retry (NFR-REL-2).
 */
@Entity('audit_log')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Stable dedupe key; a retried job writing the same event is a no-op. */
  @Index('uq_audit_event_id', { unique: true })
  @Column({ name: 'event_id' })
  eventId!: string;

  /** Owning org, or null for platform/system-level events. */
  @Index()
  @Column({ name: 'org_id', type: 'uuid', nullable: true })
  orgId!: string | null;

  /** User who triggered the action, or null for system actions. */
  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  /** Stable action code, e.g. 'issue.created', 'auth.login', 'project.deleted'. */
  @Index()
  @Column()
  action!: string;

  @Column({ name: 'target_type', type: 'varchar', nullable: true })
  targetType!: string | null;

  @Column({ name: 'target_id', type: 'varchar', nullable: true })
  targetId!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: Record<string, unknown> | null;

  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
