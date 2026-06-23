import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../../identity/entities/organization.entity';

/**
 * A tenant's monthly AI token budget (M8, FR-PLAT-3). One row per org; a null
 * limit means "unlimited". When usage reaches the limit, AI calls are throttled
 * with a clear error rather than silently failing or running up cost.
 */
@Entity('ai_budgets')
@Index('uq_ai_budgets_org', ['orgId'], { unique: true })
export class AiBudget {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'org_id', type: 'uuid' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  /** Max AI tokens per period; null = unlimited. */
  @Column({ name: 'monthly_token_limit', type: 'bigint', nullable: true })
  monthlyTokenLimit!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
