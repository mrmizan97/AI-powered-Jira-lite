import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../identity/entities/organization.entity';
import { IssuePriority } from '../issue-priority.enum';
import { IssueStatus } from '../issue-status.enum';
import { IssueLabel } from './issue-label.entity';
import { Project } from './project.entity';

/**
 * An issue / card (SRS: FR-CORE-2). Tenant-scoped via orgId; lives in a project
 * and sits in one workflow column (status). `position` is a sparse float used to
 * order cards within a column without renumbering siblings on every drag
 * (SRS: FR-CORE-4) — see IssuesService.move for how gaps are chosen.
 */
@Entity('issues')
// The board reads "this project's cards in this column, ordered" constantly;
// this composite index covers exactly that access path.
@Index('idx_issues_board', ['orgId', 'projectId', 'status', 'position'])
export class Issue {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  @Index()
  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column()
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  /**
   * Bumped on every description edit. Editors send the version they based their
   * change on; a mismatch means someone else saved first (SRS: FR-RT-5).
   */
  @Column({ name: 'description_version', type: 'int', default: 0 })
  descriptionVersion!: number;

  @Column({ type: 'enum', enum: IssueStatus, default: IssueStatus.Todo })
  status!: IssueStatus;

  @Column({ type: 'enum', enum: IssuePriority, default: IssuePriority.Medium })
  priority!: IssuePriority;

  /** Membership id of the assignee (a member of THIS org), or null if unassigned. */
  @Index()
  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'due_date', type: 'timestamptz', nullable: true })
  dueDate!: Date | null;

  /** Sort key within a column. Larger = lower in the column. */
  @Column({ type: 'double precision', default: 0 })
  position!: number;

  /** User id of whoever created the card (global users table). */
  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById!: string;

  @OneToMany(() => IssueLabel, (link) => link.issue)
  labels!: IssueLabel[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
