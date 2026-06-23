import { Injectable } from '@nestjs/common';
import { RagIngestionService } from '../../ai/rag/rag-ingestion.service';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Membership } from '../../identity/entities/membership.entity';
import { BoardBroadcaster } from '../../realtime/board.broadcaster';
import { BoardEvent } from '../../realtime/board-events';
import { NotificationsService } from '../../realtime/notifications/notifications.service';
import { Comment } from '../entities/comment.entity';
import { Issue } from '../entities/issue.entity';
import { CreateCommentDto } from './dto/create-comment.dto';

/** Pulls @email mentions out of a comment body. */
const MENTION_RE = /@([\w.+-]+@[\w-]+\.[\w.-]+)/g;

/**
 * Issue comments (SRS: FR-CORE-5). Scoped to the org; a new comment is pushed to
 * everyone watching the issue's board so threads update live (SRS: FR-RT-1), and
 * any @mentioned members get a notification (FR-RT-6).
 */
@Injectable()
export class CommentsService {
  constructor(
    @InjectTenantRepo(Comment)
    private readonly comments: TenantScopedRepository<Comment>,
    @InjectTenantRepo(Issue)
    private readonly issues: TenantScopedRepository<Issue>,
    @InjectTenantRepo(Membership)
    private readonly memberships: TenantScopedRepository<Membership>,
    private readonly board: BoardBroadcaster,
    private readonly notifications: NotificationsService,
    private readonly rag: RagIngestionService,
  ) {}

  async create(
    issueId: string,
    authorId: string,
    dto: CreateCommentDto,
  ): Promise<Comment> {
    // Issue must exist in this org before we hang a comment off it.
    const issue = await this.issues.findOneOrFail({ where: { id: issueId } });
    const comment = await this.comments.save({
      issueId,
      authorId,
      body: dto.body,
    });

    await this.board.emitToBoard(
      this.comments.orgId,
      issue.projectId,
      BoardEvent.CommentCreated,
      comment,
    );
    await this.notifyMentions(issueId, authorId, dto.body);
    await this.rag.reindex(this.comments.orgId, 'comment', comment.id);
    return comment;
  }

  /** Notify any org members @mentioned by email in the comment (FR-RT-6). */
  private async notifyMentions(
    issueId: string,
    authorId: string,
    body: string,
  ): Promise<void> {
    const emails = new Set(
      [...body.matchAll(MENTION_RE)].map((m) => m[1].toLowerCase()),
    );
    if (emails.size === 0) return;
    // Only members of THIS org can be mentioned (scoped lookup).
    const members = await this.memberships.find({
      relations: { user: true },
    });
    for (const m of members) {
      if (emails.has(m.user.email.toLowerCase())) {
        await this.notifications.notify({
          orgId: this.comments.orgId,
          recipientId: m.userId,
          actorId: authorId,
          type: 'mention',
          issueId,
          message: 'mentioned you in a comment',
        });
      }
    }
  }

  async list(issueId: string): Promise<Comment[]> {
    await this.issues.findOneOrFail({ where: { id: issueId } });
    return this.comments.find({
      where: { issueId },
      order: { createdAt: 'ASC' },
    });
  }

  async remove(issueId: string, commentId: string): Promise<void> {
    const comment = await this.comments.findOneOrFail({
      where: { id: commentId, issueId },
    });
    await this.comments.deleteById(comment.id);
    await this.rag.remove(this.comments.orgId, 'comment', comment.id);
  }
}
