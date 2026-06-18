import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A global identity (a person). Users are NOT tenant-scoped — one user can
 * belong to several orgs via Memberships (SRS: FR-TEN-5). Email is unique
 * across the whole system.
 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column()
  email!: string;

  /** bcrypt hash — never returned to clients. */
  @Column({ name: 'password_hash' })
  passwordHash!: string;

  @Column()
  name!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
