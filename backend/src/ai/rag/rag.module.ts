import { Module, Provider } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppRole } from '../../core/config/env.validation';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Comment } from '../../tracker/entities/comment.entity';
import { Issue } from '../../tracker/entities/issue.entity';
import { LlmModule } from '../llm/llm.module';
import { EmbeddingChunkRepository } from './embedding-chunk.repository';
import { EmbeddingChunk } from './entities/embedding-chunk.entity';
import { EmbeddingService } from './embedding.service';
import { RagBackfillService } from './rag-backfill.service';
import { RagController } from './rag.controller';
import { RagIngestionProcessor } from './rag-ingestion.processor';
import { RagIngestionService } from './rag-ingestion.service';
import { RagRetrievalService } from './rag-retrieval.service';
import { RagService } from './rag.service';
import { RAG_QUEUE } from './rag.constants';
import { SemanticCache } from './semantic-cache';

// Producers run everywhere; the ingestion processor only drains the queue on a
// node that plays the worker role (same gate as the audit processor).
const providers: Provider[] = [
  EmbeddingService,
  EmbeddingChunkRepository,
  RagRetrievalService,
  RagIngestionService,
  RagBackfillService,
  SemanticCache,
  RagService,
  tenantRepositoryProvider(Issue),
  tenantRepositoryProvider(Comment),
];
if ((process.env.APP_ROLE ?? AppRole.All) !== AppRole.Api) {
  providers.push(RagIngestionProcessor);
}

/**
 * Per-tenant RAG (M6, FR-AI-3). Owns the embedding store, the chunk → embed →
 * upsert ingestion pipeline, org-filtered hybrid retrieval, and the grounded
 * "ask your workspace" answer path. Exports {@link RagIngestionService} so the
 * tracker can keep the index in sync on writes.
 */
@Module({
  imports: [
    LlmModule,
    TypeOrmModule.forFeature([EmbeddingChunk, Issue, Comment]),
    BullModule.registerQueue({ name: RAG_QUEUE }),
  ],
  controllers: [RagController],
  providers,
  exports: [RagIngestionService],
})
export class RagModule {}
