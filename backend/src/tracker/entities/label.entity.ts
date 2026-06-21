import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Organization } from '../../identity/entities/organization.entity';

/**
 * A label/tag (SRS: FR-CORE-7). Labels are org-wide (not per-project) so the same
 * "bug"/"backend" vocabulary is reusable across projects. Unique by name within
 * the org.
 */
@Entity('labels')
@Index('uq_labels_org_name', ['orgId', 'name'], { unique: true })
export class Label {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  @Column()
  name!: string;

  /** Hex colour for the chip, e.g. "#6c5ce7". */
  @Column({ default: '#888888' })
  color!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
