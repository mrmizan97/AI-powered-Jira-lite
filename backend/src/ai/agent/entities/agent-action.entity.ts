import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Organization } from '../../../identity/entities/organization.entity';

/** Outcome of a single agent tool attempt. */
export type AgentActionStatus = 'ok' | 'denied' | 'error';

/**
 * Audit record for one agent tool call (M7, SRS: FR-AI-4.4). Every attempt is
 * logged — including ones **denied** by the RBAC re-check — so the security
 * trail shows not just what the agent did, but what it tried and was refused.
 * Tenant-scoped via orgId; grouped per run via runId.
 */
@Entity('agent_actions')
@Index('idx_agent_actions_org_run', ['orgId', 'runId'])
export class AgentAction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  /** The acting user whose authority the tool ran under. */
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  /** Groups all the steps of a single agent run. */
  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** 1-based step index within the run. */
  @Column({ type: 'int' })
  step!: number;

  @Column()
  tool!: string;

  /** The arguments the agent passed to the tool. */
  @Column({ type: 'jsonb', nullable: true })
  input!: Record<string, unknown> | null;

  /** A short summary of the result (or the denial/error reason). */
  @Column({ type: 'text', nullable: true })
  output!: string | null;

  @Column({ type: 'varchar' })
  status!: AgentActionStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
