import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { EmbeddingChunkRepository } from '../src/ai/rag/embedding-chunk.repository';
import { EmbeddingChunk } from '../src/ai/rag/entities/embedding-chunk.entity';
import { EMBEDDING_DIM } from '../src/ai/rag/rag.constants';
import { InitRagEmbeddings1719400000000 } from '../src/core/database/migrations/1719400000000-InitRagEmbeddings';

/**
 * Security acceptance for per-tenant RAG (SRS: FR-AI-3.2, NFR-SEC-1/5). Proves
 * the hard invariant: retrieval NEVER crosses the tenant boundary. We give one
 * org's chunk a vector *identical to the query* — so without the `org_id` filter
 * it would rank first — and assert the other org still never sees it. Runs
 * against real pgvector via Testcontainers; uses fake embeddings (no provider).
 */
describe('RAG tenant isolation (e2e)', () => {
  let pg: Awaited<ReturnType<PostgreSqlContainer['start']>>;
  let ds: DataSource;
  let chunks: EmbeddingChunkRepository;

  const orgA = randomUUID();
  const orgB = randomUUID();
  const issueA = randomUUID();
  const issueB = randomUUID();
  const vec = (fill: number) => Array(EMBEDDING_DIM).fill(fill);

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('flowboard')
      .withUsername('flowboard')
      .withPassword('flowboard')
      .start();

    ds = new DataSource({
      type: 'postgres',
      host: pg.getHost(),
      port: pg.getMappedPort(5432),
      username: pg.getUsername(),
      password: pg.getPassword(),
      database: pg.getDatabase(),
      synchronize: false,
      entities: [EmbeddingChunk],
      migrations: [InitRagEmbeddings1719400000000],
    });
    await ds.initialize();
    await ds.runMigrations();

    chunks = new EmbeddingChunkRepository(ds.getRepository(EmbeddingChunk));

    // Org A: a faint vector + the word "alpha". Org B: a vector IDENTICAL to the
    // query (cosine 1) + the word "banana".
    await chunks.replaceSource(orgA, 'issue', issueA, [
      { content: 'alpha apple checkout flow', embedding: vec(0.05) },
    ]);
    await chunks.replaceSource(orgB, 'issue', issueB, [
      { content: 'bravo banana payment bug', embedding: vec(0.1) },
    ]);
  }, 120000);

  afterAll(async () => {
    await ds?.destroy();
    await pg?.stop();
  });

  it('semantic search never returns another org’s chunk, even when it ranks higher', async () => {
    const asA = await chunks.semanticSearch(orgA, vec(0.1), 10);
    expect(asA.length).toBeGreaterThan(0);
    expect(asA.every((c) => c.sourceId === issueA)).toBe(true);
    expect(asA.some((c) => c.sourceId === issueB)).toBe(false);

    const asB = await chunks.semanticSearch(orgB, vec(0.1), 10);
    expect(asB.every((c) => c.sourceId === issueB)).toBe(true);
  });

  it('keyword search is tenant-scoped', async () => {
    // "banana" exists only in org B's content.
    expect(await chunks.keywordSearch(orgA, 'banana', 10)).toEqual([]);
    const asB = await chunks.keywordSearch(orgB, 'banana', 10);
    expect(asB.some((c) => c.sourceId === issueB)).toBe(true);
  });

  it('removing a source only affects its own org', async () => {
    await chunks.removeSource(orgA, 'issue', issueA);
    expect(await chunks.semanticSearch(orgA, vec(0.1), 10)).toEqual([]);
    // Org B is untouched.
    const asB = await chunks.semanticSearch(orgB, vec(0.1), 10);
    expect(asB.some((c) => c.sourceId === issueB)).toBe(true);
  });
});
