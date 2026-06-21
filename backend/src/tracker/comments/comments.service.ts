import { Injectable } from '@nestjs/common';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { BoardBroadcaster } from '../../realtime/board.broadcaster';
import { BoardEvent } from '../../realtime/board-events';
import { Comment } from '../entities/comment.entity';
import { Issue } from '../entities/issue.entity';
import { CreateCommentDto } from './dto/create-comment.dto';

/**
 * Issue comments (SRS: FR-CORE-5). Scoped to the org; a new comment is pushed to
 * everyone watching the issue's board so threads update live (SRS: FR-RT-1).
 */
@Injectable()
export class CommentsService {
  constructor(
    @InjectTenantRepo(Comment)
    private readonly comments: TenantScopedRepository<Comment>,
    @InjectTenantRepo(Issue)
    private readonly issues: TenantScopedRepository<Issue>,
    private readonly board: BoardBroadcaster,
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

    this.board.emitToBoard(
      this.comments.orgId,
      issue.projectId,
      BoardEvent.CommentCreated,
      comment,
    );
    return comment;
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
  }
}
