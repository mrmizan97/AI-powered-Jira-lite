import { Injectable } from '@nestjs/common';
import {
  EmbeddingChunkRepository,
  RetrievedChunk,
} from './embedding-chunk.repository';
import { EmbeddingService } from './embedding.service';
import { reciprocalRankFusion } from './rrf.util';

/** How many candidates each half pulls before fusion, and how many survive. */
const PER_HALF = 12;
const DEFAULT_TOP_K = 6;

/**
 * The RAG read path's retrieval stage (M6, FR-AI-3.2/3.3). Embeds the query,
 * runs semantic + keyword search **both scoped to the tenant by `org_id`**, and
 * fuses the two rankings with RRF. Every result is, by construction, the
 * caller's own data — the tenant filter is applied in SQL before any ranking.
 */
@Injectable()
export class RagRetrievalService {
  constructor(
    private readonly chunks: EmbeddingChunkRepository,
    private readonly embeddings: EmbeddingService,
  ) {}

  isConfigured(): boolean {
    return this.embeddings.isConfigured();
  }

  async retrieve(
    orgId: string,
    query: string,
    opts: { topK?: number; embedding?: number[] } = {},
  ): Promise<RetrievedChunk[]> {
    const topK = opts.topK ?? DEFAULT_TOP_K;
    const queryEmbedding = opts.embedding ?? (await this.embeddings.embedOne(query));

    const [semantic, keyword] = await Promise.all([
      this.chunks.semanticSearch(orgId, queryEmbedding, PER_HALF),
      this.chunks.keywordSearch(orgId, query, PER_HALF),
    ]);

    return reciprocalRankFusion([semantic, keyword]).slice(0, topK);
  }
}
