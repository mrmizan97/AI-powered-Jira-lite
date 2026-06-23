import { Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { Comment } from '../../tracker/entities/comment.entity';
import { Issue } from '../../tracker/entities/issue.entity';
import { QueueMetricsService } from '../../platform/jobs/queue-metrics.service';
import { chunkText } from './chunk.util';
import { EmbeddingChunkRepository } from './embedding-chunk.repository';
import { EmbeddingService } from './embedding.service';
import { RAG_QUEUE, RagIngestJob } from './rag.constants';

/**
 * Consumer side of the RAG ingestion pipeline (M6, FR-AI-3.1/3.5). For a source
 * record it loads the current text, chunks it, embeds the chunks, and replaces
 * that source's rows in pgvector — so the index always reflects the latest data.
 * Idempotent (replace-by-source), so retries and duplicate enqueues are safe.
 *
 * If embeddings aren't configured it no-ops: RAG simply has no index rather than
 * the queue wedging on a permanent failure.
 */
@Processor(RAG_QUEUE)
export class RagIngestionProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(RagIngestionProcessor.name);

  constructor(
    @InjectQueue(RAG_QUEUE) private readonly queue: Queue,
    @InjectRepository(Issue) private readonly issues: Repository<Issue>,
    @InjectRepository(Comment) private readonly comments: Repository<Comment>,
    private readonly chunks: EmbeddingChunkRepository,
    private readonly embeddings: EmbeddingService,
    private readonly queueMetrics: QueueMetricsService,
  ) {
    super();
  }

  onModuleInit(): void {
    this.queueMetrics.register(this.queue);
  }

  async process(job: Job<RagIngestJob>): Promise<void> {
    const { op, orgId, sourceType, sourceId } = job.data;

    if (op === 'remove') {
      await this.chunks.removeSource(orgId, sourceType, sourceId);
      return;
    }

    if (!this.embeddings.isConfigured()) {
      this.logger.debug('Embeddings not configured; skipping RAG ingestion');
      return;
    }

    const loaded = await this.loadSource(orgId, sourceType, sourceId);
    if (!loaded) {
      // Source vanished between enqueue and processing — clean up any chunks.
      await this.chunks.removeSource(orgId, sourceType, sourceId);
      return;
    }

    const pieces = chunkText(loaded.text);
    if (pieces.length === 0) {
      await this.chunks.removeSource(orgId, sourceType, sourceId);
      return;
    }

    const vectors = await this.embeddings.embed(pieces);
    await this.chunks.replaceSource(
      orgId,
      sourceType,
      sourceId,
      pieces.map((content, i) => ({
        content,
        embedding: vectors[i],
        metadata: loaded.metadata,
      })),
    );
  }

  /** Load the current text + citation metadata for a source, scoped to the org. */
  private async loadSource(
    orgId: string,
    sourceType: RagIngestJob['sourceType'],
    sourceId: string,
  ): Promise<{ text: string; metadata: Record<string, unknown> } | null> {
    if (sourceType === 'issue') {
      const issue = await this.issues.findOne({
        where: { id: sourceId, orgId },
      });
      if (!issue) return null;
      const text = [issue.title, issue.description ?? '']
        .filter(Boolean)
        .join('\n\n');
      return {
        text,
        metadata: {
          sourceType,
          sourceId,
          issueId: issue.id,
          projectId: issue.projectId,
          title: issue.title,
        },
      };
    }

    const comment = await this.comments.findOne({
      where: { id: sourceId, orgId },
    });
    if (!comment) return null;
    return {
      text: comment.body,
      metadata: {
        sourceType,
        sourceId,
        issueId: comment.issueId,
      },
    };
  }
}
