import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Membership } from './membership.entity';
import { Team } from './team.entity';

/**
 * Join row placing a Membership on a Team (SRS: FR-TEN-5 — a user may belong to
 * multiple teams). Carries orgId so it stays tenant-scoped like everything else.
 */
@Entity('team_members')
@Unique('uq_team_member', ['teamId', 'membershipId'])
export class TeamMember {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @Index()
  @Column({ name: 'team_id' })
  teamId!: string;

  @ManyToOne(() => Team, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  team!: Team;

  @Index()
  @Column({ name: 'membership_id' })
  membershipId!: string;

  @ManyToOne(() => Membership, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'membership_id' })
  membership!: Membership;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
