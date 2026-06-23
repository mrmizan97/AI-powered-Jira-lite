import { Injectable } from '@nestjs/common';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Comment } from '../../tracker/entities/comment.entity';
import { Issue } from '../../tracker/entities/issue.entity';
import { RagIngestionService } from './rag-ingestion.service';

/**
 * Backfills the RAG index for the current tenant (M6) — enqueues a reindex for
 * every existing issue and comment. Useful for the initial index of data created
 * before RAG was enabled, or after changing the embedding model. Tenant-scoped,
 * so it only ever touches the caller's own records.
 */
@Injectable()
export class RagBackfillService {
  constructor(
    @InjectTenantRepo(Issue)
    private readonly issues: TenantScopedRepository<Issue>,
    @InjectTenantRepo(Comment)
    private readonly comments: TenantScopedRepository<Comment>,
    private readonly ingestion: RagIngestionService,
  ) {}

  async backfill(orgId: string): Promise<{ issues: number; comments: number }> {
    const issues = await this.issues.find({ select: { id: true } });
    for (const issue of issues) {
      await this.ingestion.reindex(orgId, 'issue', issue.id);
    }
    const comments = await this.comments.find({ select: { id: true } });
    for (const comment of comments) {
      await this.ingestion.reindex(orgId, 'comment', comment.id);
    }
    return { issues: issues.length, comments: comments.length };
  }
}
