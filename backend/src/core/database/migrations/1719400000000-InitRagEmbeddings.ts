import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * M6 — per-tenant RAG store (ADR-6). One row per chunk of an issue/comment,
 * carrying its `org_id` so retrieval can filter by tenant *before* similarity
 * (FR-AI-3.2) — tenant isolation is a hard SQL predicate, not a ranking hint.
 *
 * Columns of note:
 * - `embedding vector(1536)` — pgvector column; cosine ANN via an HNSW index.
 *   Dimension is fixed app-wide (see EMBEDDING_DIM) because the column type is
 *   shared across every tenant.
 * - `content_tsv` — a STORED generated tsvector for the keyword half of hybrid
 *   search (FR-AI-3.3); never written by hand.
 */
export class InitRagEmbeddings1719400000000 implements MigrationInterface {
  name = 'InitRagEmbeddings1719400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`);

    await queryRunner.query(`
      CREATE TABLE "embedding_chunk" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "org_id" uuid NOT NULL,
        "source_type" character varying NOT NULL,
        "source_id" uuid NOT NULL,
        "chunk_index" integer NOT NULL DEFAULT 0,
        "content" text NOT NULL,
        "content_tsv" tsvector GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED,
        "embedding" vector(1536) NOT NULL,
        "metadata" jsonb,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_embedding_chunk" PRIMARY KEY ("id")
      )
    `);

    // Tenant filter + per-source lookup (re-index deletes by this key). org_id
    // leads so every query is tenant-scoped from the first predicate.
    await queryRunner.query(
      `CREATE INDEX "idx_embedding_chunk_org_source"
         ON "embedding_chunk" ("org_id", "source_type", "source_id")`,
    );
    // Keyword half of hybrid search.
    await queryRunner.query(
      `CREATE INDEX "idx_embedding_chunk_tsv"
         ON "embedding_chunk" USING GIN ("content_tsv")`,
    );
    // Semantic half: cosine ANN. HNSW needs no training pass, unlike ivfflat.
    await queryRunner.query(
      `CREATE INDEX "idx_embedding_chunk_embedding"
         ON "embedding_chunk" USING hnsw ("embedding" vector_cosine_ops)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "embedding_chunk"`);
    // Leave the `vector` extension installed — other objects may rely on it and
    // dropping an extension other migrations enabled is needlessly destructive.
  }
}
