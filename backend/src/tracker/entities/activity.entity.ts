import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Issue } from './issue.entity';

/**
 * Per-issue audit trail (SRS: FR-CORE-6): who changed which field, from what to
 * what, and when. Append-only — rows are never updated. `field` is a stable code
 * ('created', 'status', 'priority', 'assignee', 'title', 'description', 'due_date')
 * rather than a free-text sentence so the UI can render it however it likes.
 */
@Entity('issue_activities')
export class Activity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @Index()
  @Column({ name: 'issue_id', type: 'uuid' })
  issueId!: string;

  @ManyToOne(() => Issue, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'issue_id' })
  issue!: Issue;

  /** User id of whoever made the change. */
  @Column({ name: 'actor_id', type: 'uuid' })
  actorId!: string;

  /** Which field changed (or 'created' for the birth of the issue). */
  @Column()
  field!: string;

  @Column({ name: 'old_value', type: 'text', nullable: true })
  oldValue!: string | null;

  @Column({ name: 'new_value', type: 'text', nullable: true })
  newValue!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
