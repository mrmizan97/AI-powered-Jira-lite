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
import { Organization } from '../../identity/entities/organization.entity';
import { Team } from '../../identity/entities/team.entity';

/**
 * A project (SRS: FR-CORE-1). Tenant-scoped via orgId and owned by a team within
 * that org. The `key` is the short prefix shown on cards (e.g. "ENG"); it's unique
 * per org so two teams can't both grab "ENG".
 */
@Entity('projects')
@Index('uq_projects_org_key', ['orgId', 'key'], { unique: true })
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  @Index()
  @Column({ name: 'team_id', type: 'uuid' })
  teamId!: string;

  @ManyToOne(() => Team, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  team!: Team;

  @Column()
  name!: string;

  /** Short uppercase prefix for the project's cards, e.g. "ENG". */
  @Column()
  key!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
