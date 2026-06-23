import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A single embedded chunk of a tenant's content (M6, ADR-6). `orgId` is the hard
 * tenant boundary used by every retrieval query (FR-AI-3.2).
 *
 * The `embedding vector(1536)` and generated `content_tsv` columns live in the
 * DB (see the InitRagEmbeddings migration) but are deliberately NOT mapped here:
 * TypeORM has no pgvector type, and both are written/queried via raw SQL in
 * {@link EmbeddingChunkRepository}. This entity covers the scalar columns so the
 * module can use a normal repository for inserts of those fields and deletes.
 */
@Entity('embedding_chunk')
@Index('idx_embedding_chunk_org_source', ['orgId', 'sourceType', 'sourceId'])
export class EmbeddingChunk {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'org_id', type: 'uuid' })
  orgId!: string;

  @Column({ name: 'source_type' })
  sourceType!: string;

  @Column({ name: 'source_id', type: 'uuid' })
  sourceId!: string;

  @Column({ name: 'chunk_index', type: 'int', default: 0 })
  chunkIndex!: number;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
