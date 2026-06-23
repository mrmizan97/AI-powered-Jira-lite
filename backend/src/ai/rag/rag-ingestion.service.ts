import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { RAG_JOB, RAG_QUEUE, RagSourceType } from './rag.constants';

/**
 * Producer side of the RAG ingestion pipeline (M6, FR-AI-3.1/3.5). Domain code
 * (issues, comments) calls these on create/update/delete to keep the index in
 * sync with the data. Enqueue-only and best-effort: a queue hiccup must never
 * fail the underlying tracker write — at worst the index is briefly stale.
 */
@Injectable()
export class RagIngestionService {
  private readonly logger = new Logger(RagIngestionService.name);

  constructor(@InjectQueue(RAG_QUEUE) private readonly queue: Queue) {}

  /** Re-embed a source record (after create or update). */
  async reindex(
    orgId: string,
    sourceType: RagSourceType,
    sourceId: string,
  ): Promise<void> {
    await this.enqueue({ op: 'reindex', orgId, sourceType, sourceId });
  }

  /** Drop a source record's chunks (after delete). */
  async remove(
    orgId: string,
    sourceType: RagSourceType,
    sourceId: string,
  ): Promise<void> {
    await this.enqueue({ op: 'remove', orgId, sourceType, sourceId });
  }

  private async enqueue(data: {
    op: 'reindex' | 'remove';
    orgId: string;
    sourceType: RagSourceType;
    sourceId: string;
  }): Promise<void> {
    try {
      await this.queue.add(RAG_JOB, data);
    } catch (err) {
      this.logger.warn(
        `Failed to enqueue RAG ${data.op} for ${data.sourceType} ${data.sourceId}: ${
          (err as Error).message
        }`,
      );
    }
  }
}
