/**
 * Fixed embedding dimension for the pgvector `embedding_chunk.embedding` column
 * (M6). The column type is shared across every tenant, so the dimension is an
 * app-wide constant rather than per-tenant — it must match the configured
 * embedding model (default: OpenAI `text-embedding-3-small`, 1536 dims).
 */
export const EMBEDDING_DIM = 1536;

/** Queue + job name for asynchronous chunk → embed → upsert ingestion. */
export const RAG_QUEUE = 'rag-ingest';
export const RAG_JOB = 'ingest';

/** Kinds of records the RAG index covers. */
export type RagSourceType = 'issue' | 'comment';

/**
 * One ingestion request: re-index or remove the chunks for a single source
 * record. `op: 'remove'` carries no content — it just deletes existing chunks.
 */
export interface RagIngestJob {
  op: 'reindex' | 'remove';
  orgId: string;
  sourceType: RagSourceType;
  sourceId: string;
}
