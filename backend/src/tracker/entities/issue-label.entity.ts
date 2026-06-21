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
import { Label } from './label.entity';

/**
 * Join row tying a label to an issue (SRS: FR-CORE-7, many-to-many). Carries
 * orgId like every tenant-scoped table so the scoped repository can guard it the
 * same way as everything else. Unique per (issue, label) — applying the same
 * label twice is a no-op, not a duplicate.
 */
@Entity('issue_labels')
@Index('uq_issue_label', ['issueId', 'labelId'], { unique: true })
export class IssueLabel {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @Index()
  @Column({ name: 'issue_id', type: 'uuid' })
  issueId!: string;

  @ManyToOne(() => Issue, (issue) => issue.labels, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'issue_id' })
  issue!: Issue;

  @Column({ name: 'label_id', type: 'uuid' })
  labelId!: string;

  @ManyToOne(() => Label, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'label_id' })
  label!: Label;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
