import { Injectable } from '@nestjs/common';
import { RedisService } from '../../core/redis/redis.service';
import { cosineSimilarity } from './vector.util';

/** A cached answer plus the question embedding that produced it. */
interface CachedAnswer<T> {
  embedding: number[];
  value: T;
}

/** Above this cosine similarity, two questions are treated as the same query. */
const HIT_THRESHOLD = 0.95;
/** Per-org cache size and TTL. Small + short-lived: a recency aid, not storage. */
const MAX_ENTRIES = 25;
const TTL_SECONDS = 600;

/**
 * A per-tenant **semantic** cache of recent RAG answers (M6, FR-AI-7). Keyed by
 * the question's embedding rather than its exact text, so "what's overdue?" and
 * "show me overdue work" can share a cached answer. Strictly scoped per org —
 * one tenant's cache is never consulted for another.
 */
@Injectable()
export class SemanticCache {
  constructor(private readonly redis: RedisService) {}

  /** Return a cached value whose question is semantically close, else null. */
  async get<T>(orgId: string, embedding: number[]): Promise<T | null> {
    const entries =
      (await this.redis.get<CachedAnswer<T>[]>(this.key(orgId))) ?? [];
    let best: { value: T; score: number } | null = null;
    for (const e of entries) {
      const score = cosineSimilarity(embedding, e.embedding);
      if (score >= HIT_THRESHOLD && (!best || score > best.score)) {
        best = { value: e.value, score };
      }
    }
    return best ? best.value : null;
  }

  /** Record an answer against its question embedding (most-recent-first, capped). */
  async put<T>(orgId: string, embedding: number[], value: T): Promise<void> {
    const key = this.key(orgId);
    const entries =
      (await this.redis.get<CachedAnswer<T>[]>(key)) ?? [];
    const next = [{ embedding, value }, ...entries].slice(0, MAX_ENTRIES);
    await this.redis.set(key, next, TTL_SECONDS);
  }

  private key(orgId: string): string {
    return `rag:qcache:${orgId}`;
  }
}
