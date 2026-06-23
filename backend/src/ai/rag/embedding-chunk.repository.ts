import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmbeddingService } from './embedding.service';
import { EmbeddingChunk } from './entities/embedding-chunk.entity';
import { RagSourceType } from './rag.constants';

/** A chunk to persist (its embedding already computed). */
export interface ChunkToStore {
  content: string;
  embedding: number[];
  metadata?: Record<string, unknown> | null;
}

/** A retrieved chunk with its similarity/relevance score for the half it came from. */
export interface RetrievedChunk {
  id: string;
  sourceType: string;
  sourceId: string;
  content: string;
  metadata: Record<string, unknown> | null;
  score: number;
}

/**
 * All pgvector access for RAG, kept in raw SQL because TypeORM has no vector
 * type (M6). The single invariant every method here upholds: **`org_id` is the
 * first WHERE predicate on every read**, so a tenant can never retrieve another
 * tenant's chunks (FR-AI-3.2, NFR-SEC-1/5). The scalar repo handles deletes.
 */
@Injectable()
export class EmbeddingChunkRepository {
  constructor(
    @InjectRepository(EmbeddingChunk)
    private readonly repo: Repository<EmbeddingChunk>,
  ) {}

  /** Re-index a source: replace all its chunks atomically. */
  async replaceSource(
    orgId: string,
    sourceType: RagSourceType,
    sourceId: string,
    chunks: ChunkToStore[],
  ): Promise<void> {
    await this.repo.manager.transaction(async (tx) => {
      await tx.query(
        `DELETE FROM embedding_chunk
           WHERE org_id = $1 AND source_type = $2 AND source_id = $3`,
        [orgId, sourceType, sourceId],
      );
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        await tx.query(
          `INSERT INTO embedding_chunk
             (org_id, source_type, source_id, chunk_index, content, embedding, metadata)
           VALUES ($1, $2, $3, $4, $5, $6::vector, $7)`,
          [
            orgId,
            sourceType,
            sourceId,
            i,
            c.content,
            EmbeddingService.toVectorLiteral(c.embedding),
            c.metadata ? JSON.stringify(c.metadata) : null,
          ],
        );
      }
    });
  }

  /** Drop every chunk for a source (delete/unindex). */
  async removeSource(
    orgId: string,
    sourceType: RagSourceType,
    sourceId: string,
  ): Promise<void> {
    await this.repo.delete({ orgId, sourceType, sourceId });
  }

  /** Semantic (cosine) nearest neighbours within the tenant. */
  async semanticSearch(
    orgId: string,
    queryEmbedding: number[],
    limit: number,
  ): Promise<RetrievedChunk[]> {
    const rows = await this.repo.query(
      `SELECT id, source_type, source_id, content, metadata,
              1 - (embedding <=> $2::vector) AS score
         FROM embedding_chunk
        WHERE org_id = $1
        ORDER BY embedding <=> $2::vector
        LIMIT $3`,
      [orgId, EmbeddingService.toVectorLiteral(queryEmbedding), limit],
    );
    return this.map(rows);
  }

  /** Keyword (full-text) matches within the tenant. */
  async keywordSearch(
    orgId: string,
    query: string,
    limit: number,
  ): Promise<RetrievedChunk[]> {
    const rows = await this.repo.query(
      `SELECT id, source_type, source_id, content, metadata,
              ts_rank(content_tsv, plainto_tsquery('english', $2)) AS score
         FROM embedding_chunk
        WHERE org_id = $1
          AND content_tsv @@ plainto_tsquery('english', $2)
        ORDER BY score DESC
        LIMIT $3`,
      [orgId, query, limit],
    );
    return this.map(rows);
  }

  private map(rows: RawRow[]): RetrievedChunk[] {
    return rows.map((r) => ({
      id: r.id,
      sourceType: r.source_type,
      sourceId: r.source_id,
      content: r.content,
      metadata: r.metadata ?? null,
      score: Number(r.score),
    }));
  }
}

interface RawRow {
  id: string;
  source_type: string;
  source_id: string;
  content: string;
  metadata: Record<string, unknown> | null;
  score: number | string;
}
