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
import { LlmProvider } from '../provider.enum';

/**
 * An org's bring-your-own-key AI configuration (M5). Tenant-scoped via orgId;
 * exactly one per org (unique index). The API key is stored encrypted at rest
 * (see SecretCipher) and is never returned to clients.
 */
@Entity('ai_provider_configs')
@Index('uq_ai_provider_config_org', ['orgId'], { unique: true })
export class AiProviderConfig {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ name: 'org_id' })
  orgId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'org_id' })
  organization!: Organization;

  @Column({ type: 'enum', enum: LlmProvider, enumName: 'llm_provider_enum' })
  provider!: LlmProvider;

  /** AES-256-GCM ciphertext of the provider API key. Never sent to clients. */
  @Column({ name: 'api_key_cipher', type: 'text' })
  apiKeyCipher!: string;

  /** Optional model override; null = use the adapter's default model. */
  @Column({ type: 'varchar', nullable: true })
  model!: string | null;

  /** Optional base URL for OpenAI-compatible providers (Groq, Ollama, …). */
  @Column({ name: 'base_url', type: 'varchar', nullable: true })
  baseUrl!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
