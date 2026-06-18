import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Role } from '../../core/rbac/role.enum';
import { Organization } from './organization.entity';

/**
 * An email invitation to join an org (SRS: FR-TEN-3). Single-use (acceptedAt is
 * stamped on use) and expiring (expiresAt). Only the SHA-256 hash of the token
 * is stored; the raw token lives only in the invite link.
 */
@Entity('invites')
export class Invite {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  @Column()
  email!: string;

  @Column({ type: 'enum', enum: Role, enumName: 'role_enum', default: Role.Member })
  role!: Role;

  /** SHA-256 of the raw invite token. Unique so a token resolves to one invite. */
  @Index({ unique: true })
  @Column({ name: 'token_hash' })
  tokenHash!: string;

  @Column({ name: 'invited_by_id', type: 'uuid' })
  invitedById!: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  acceptedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
