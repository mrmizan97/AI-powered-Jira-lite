import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A running per-tenant usage total for one billing period and metric (M8,
 * FR-PLAT-2). Incremented via an atomic upsert as work happens (e.g. AI tokens),
 * so reading current usage — and enforcing budgets — is a single fast lookup.
 * Tenant-scoped via orgId; one row per (org, period, metric).
 */
@Entity('usage_counters')
@Index('uq_usage_counters_org_period_metric', ['orgId', 'period', 'metric'], {
  unique: true,
})
export class UsageCounter {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'org_id', type: 'uuid' })
  orgId!: string;

  /** Billing period, `YYYY-MM`. */
  @Column()
  period!: string;

  /** e.g. `ai_tokens`. */
  @Column()
  metric!: string;

  @Column({ type: 'bigint', default: 0 })
  value!: string;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
