import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { postJson, ProviderHttpError } from '../llm/providers/http.util';
import { EMBEDDING_DIM } from './rag.constants';

interface OpenAiEmbeddingResponse {
  data?: { embedding?: number[] }[];
}

/**
 * Produces embedding vectors for RAG (M6). Unlike chat (per-tenant bring-your-
 * own-key), embeddings use an **app-level** model: the pgvector column has a
 * single fixed dimension shared by every tenant, so the embedding model is an
 * operator choice, not a tenant one. Speaks the OpenAI-compatible `/embeddings`
 * shape, which works with OpenAI and most compatible gateways.
 *
 * When unconfigured it reports `isConfigured() === false` so the ingestion and
 * retrieval paths degrade gracefully (no index, clean errors) instead of
 * throwing deep in a job.
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(private readonly env: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.env.get<string>('EMBEDDING_API_KEY'));
  }

  /** Embed a batch of texts, preserving order. Empty input → empty output. */
  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const key = this.env.get<string>('EMBEDDING_API_KEY');
    if (!key) {
      throw new ServiceUnavailableException('Embeddings are not configured.');
    }
    const base = (
      this.env.get<string>('EMBEDDING_BASE_URL') ?? 'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const model =
      this.env.get<string>('EMBEDDING_MODEL') ?? 'text-embedding-3-small';

    let json: OpenAiEmbeddingResponse;
    try {
      json = await postJson<OpenAiEmbeddingResponse>(`${base}/embeddings`, {
        headers: { authorization: `Bearer ${key}` },
        body: { model, input: texts },
      });
    } catch (err) {
      if (err instanceof ProviderHttpError) {
        this.logger.warn(`Embedding provider returned ${err.status}`);
      }
      throw new ServiceUnavailableException(
        'The embedding provider is unavailable right now.',
      );
    }

    const vectors = (json.data ?? []).map((d) => d.embedding ?? []);
    if (vectors.length !== texts.length) {
      throw new ServiceUnavailableException(
        'Embedding provider returned an unexpected number of vectors.',
      );
    }
    for (const v of vectors) {
      if (v.length !== EMBEDDING_DIM) {
        throw new ServiceUnavailableException(
          `Embedding model returned ${v.length} dims; expected ${EMBEDDING_DIM}. ` +
            `Set EMBEDDING_MODEL to a ${EMBEDDING_DIM}-dim model.`,
        );
      }
    }
    return vectors;
  }

  /** Embed a single text. */
  async embedOne(text: string): Promise<number[]> {
    const [vector] = await this.embed([text]);
    return vector;
  }

  /** pgvector literal form: `[v1,v2,...]`. */
  static toVectorLiteral(vector: number[]): string {
    return `[${vector.join(',')}]`;
  }
}
