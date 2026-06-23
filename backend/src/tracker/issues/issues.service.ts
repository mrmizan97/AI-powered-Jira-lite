import { ConflictException, Injectable } from '@nestjs/common';
import { RagIngestionService } from '../../ai/rag/rag-ingestion.service';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Membership } from '../../identity/entities/membership.entity';
import { AuditService } from '../../platform/audit/audit.service';
import { NotificationsService } from '../../realtime/notifications/notifications.service';
import { BoardBroadcaster } from '../../realtime/board.broadcaster';
import { BoardEvent } from '../../realtime/board-events';
import { IssueStatus } from '../issue-status.enum';
import { Activity } from '../entities/activity.entity';
import { Issue } from '../entities/issue.entity';
import { IssueLabel } from '../entities/issue-label.entity';
import { Label } from '../entities/label.entity';
import { Project } from '../entities/project.entity';
import { CreateIssueDto } from './dto/create-issue.dto';
import { MoveIssueDto } from './dto/move-issue.dto';
import { QueryIssuesDto } from './dto/query-issues.dto';
import { UpdateIssueDto } from './dto/update-issue.dto';

/** Gap left between adjacent cards so a drop usually fits without renumbering. */
const POSITION_STEP = 1000;

/** A single field change to record in the audit trail. */
interface FieldChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

/**
 * Issues — the heart of the tracker (SRS: FR-CORE-2/3/4/6). Every mutation runs
 * through tenant-scoped repositories, records an audit entry, and broadcasts to
 * anyone watching the board.
 */
@Injectable()
export class IssuesService {
  constructor(
    @InjectTenantRepo(Issue)
    private readonly issues: TenantScopedRepository<Issue>,
    @InjectTenantRepo(Project)
    private readonly projects: TenantScopedRepository<Project>,
    @InjectTenantRepo(Membership)
    private readonly memberships: TenantScopedRepository<Membership>,
    @InjectTenantRepo(Label)
    private readonly labels: TenantScopedRepository<Label>,
    @InjectTenantRepo(IssueLabel)
    private readonly issueLabels: TenantScopedRepository<IssueLabel>,
    @InjectTenantRepo(Activity)
    private readonly activities: TenantScopedRepository<Activity>,
    private readonly board: BoardBroadcaster,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly rag: RagIngestionService,
  ) {}

  async create(actorId: string, dto: CreateIssueDto): Promise<Issue> {
    // Project, assignee, and labels must all live in this org (scoped lookups).
    await this.projects.findOneOrFail({ where: { id: dto.projectId } });
    if (dto.assigneeId) {
      await this.memberships.findOneOrFail({ where: { id: dto.assigneeId } });
    }
    await this.assertLabelsExist(dto.labelIds);

    const status = dto.status ?? IssueStatus.Todo;
    const position = await this.nextPosition(dto.projectId, status);

    const issue = await this.issues.save({
      projectId: dto.projectId,
      title: dto.title,
      description: dto.description ?? null,
      status,
      ...(dto.priority ? { priority: dto.priority } : {}),
      assigneeId: dto.assigneeId ?? null,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      position,
      createdById: actorId,
    });

    if (dto.labelIds?.length) {
      await this.setLabels(issue.id, dto.labelIds);
    }

    await this.record(issue.id, actorId, [
      { field: 'created', oldValue: null, newValue: issue.title },
    ]);

    const full = await this.getWithLabels(issue.id);
    await this.board.emitToBoard(
      this.issues.orgId,
      issue.projectId,
      BoardEvent.IssueCreated,
      full,
    );
    // Platform audit trail (SRS: FR-PLAT-4). Stable eventId keeps it idempotent.
    await this.audit.record({
      eventId: `issue.created:${issue.id}`,
      orgId: this.issues.orgId,
      actorId,
      action: 'issue.created',
      targetType: 'issue',
      targetId: issue.id,
      metadata: { title: issue.title, projectId: issue.projectId },
    });
    // Keep the RAG index in sync (FR-AI-3.5) — best-effort, never blocks create.
    await this.rag.reindex(this.issues.orgId, 'issue', issue.id);
    return full;
  }

  /** Filter/search (SRS: FR-CORE-7). projectId + status + assignee + label + text. */
  async list(query: QueryIssuesDto): Promise<Issue[]> {
    const qb = this.issues
      .qb('i')
      .leftJoinAndSelect('i.labels', 'il')
      .leftJoinAndSelect('il.label', 'label');

    if (query.projectId) {
      qb.andWhere('i.project_id = :projectId', { projectId: query.projectId });
    }
    if (query.status) {
      qb.andWhere('i.status = :status', { status: query.status });
    }
    if (query.priority) {
      qb.andWhere('i.priority = :priority', { priority: query.priority });
    }
    if (query.assigneeId) {
      qb.andWhere('i.assignee_id = :assigneeId', {
        assigneeId: query.assigneeId,
      });
    }
    if (query.labelId) {
      // EXISTS keeps the label filter from dropping an issue's other labels.
      qb.andWhere(
        `EXISTS (SELECT 1 FROM issue_labels f
                 WHERE f.issue_id = i.id AND f.label_id = :labelId)`,
        { labelId: query.labelId },
      );
    }
    if (query.q) {
      qb.andWhere('(i.title ILIKE :q OR i.description ILIKE :q)', {
        q: `%${query.q}%`,
      });
    }

    // Board order: column, then position within the column.
    qb.orderBy('i.status', 'ASC').addOrderBy('i.position', 'ASC');
    return qb.getMany();
  }

  get(id: string): Promise<Issue> {
    return this.getWithLabels(id);
  }

  async update(id: string, actorId: string, dto: UpdateIssueDto): Promise<Issue> {
    const issue = await this.issues.findOneOrFail({ where: { id } });
    const changes: FieldChange[] = [];

    if (dto.title !== undefined && dto.title !== issue.title) {
      changes.push(this.change('title', issue.title, dto.title));
      issue.title = dto.title;
    }
    if (dto.description !== undefined && dto.description !== issue.description) {
      changes.push(this.change('description', issue.description, dto.description));
      issue.description = dto.description ?? null;
    }
    if (dto.status !== undefined && dto.status !== issue.status) {
      changes.push(this.change('status', issue.status, dto.status));
      issue.status = dto.status;
    }
    if (dto.priority !== undefined && dto.priority !== issue.priority) {
      changes.push(this.change('priority', issue.priority, dto.priority));
      issue.priority = dto.priority;
    }
    if (dto.dueDate !== undefined) {
      const next = dto.dueDate ? new Date(dto.dueDate) : null;
      if (this.iso(next) !== this.iso(issue.dueDate)) {
        changes.push(this.change('due_date', this.iso(issue.dueDate), this.iso(next)));
        issue.dueDate = next;
      }
    }
    let assignedToUserId: string | null = null;
    if (dto.assigneeId !== undefined && dto.assigneeId !== issue.assigneeId) {
      if (dto.assigneeId) {
        const membership = await this.memberships.findOneOrFail({
          where: { id: dto.assigneeId },
        });
        assignedToUserId = membership.userId;
      }
      changes.push(this.change('assignee', issue.assigneeId, dto.assigneeId));
      issue.assigneeId = dto.assigneeId;
    }

    if (changes.length === 0) {
      return this.getWithLabels(id); // nothing to do — don't log a no-op.
    }

    await this.issues.save(issue);
    await this.record(id, actorId, changes);
    await this.notifyOnChange(id, actorId, issue, changes, assignedToUserId);

    const full = await this.getWithLabels(id);
    await this.board.emitToBoard(
      this.issues.orgId,
      issue.projectId,
      BoardEvent.IssueUpdated,
      full,
    );
    // Re-index only when the embeddable text (title/description) actually changed.
    if (changes.some((c) => c.field === 'title' || c.field === 'description')) {
      await this.rag.reindex(this.issues.orgId, 'issue', id);
    }
    return full;
  }

  /** Drag-and-drop: set the target column + position together (SRS: FR-CORE-4). */
  async move(id: string, actorId: string, dto: MoveIssueDto): Promise<Issue> {
    const issue = await this.issues.findOneOrFail({ where: { id } });

    if (dto.status !== issue.status) {
      await this.record(id, actorId, [
        this.change('status', issue.status, dto.status),
      ]);
      issue.status = dto.status;
    }
    issue.position = dto.position;
    await this.issues.save(issue);

    const full = await this.getWithLabels(id);
    await this.board.emitToBoard(
      this.issues.orgId,
      issue.projectId,
      BoardEvent.IssueMoved,
      { id, status: full.status, position: full.position },
    );
    return full;
  }

  /**
   * Collaborative description edit with optimistic concurrency (SRS: FR-RT-5,
   * ADR-4). Rejects a stale base version so concurrent editors rebase rather than
   * clobber; on success bumps the version and broadcasts the new text live.
   */
  async editDescription(
    id: string,
    actorId: string,
    body: string | null,
    baseVersion: number,
  ): Promise<Issue> {
    const issue = await this.issues.findOneOrFail({ where: { id } });
    if (baseVersion !== issue.descriptionVersion) {
      throw new ConflictException({
        message: 'Description changed since you started editing',
        currentVersion: issue.descriptionVersion,
        currentBody: issue.description,
      });
    }
    if (body !== issue.description) {
      await this.record(id, actorId, [
        this.change('description', issue.description, body),
      ]);
    }
    issue.description = body;
    issue.descriptionVersion += 1;
    await this.issues.save(issue);

    const full = await this.getWithLabels(id);
    await this.board.emitToBoard(
      this.issues.orgId,
      issue.projectId,
      BoardEvent.DescriptionUpdated,
      {
        issueId: id,
        body: full.description,
        version: full.descriptionVersion,
        actorId,
      },
    );
    await this.rag.reindex(this.issues.orgId, 'issue', id);
    return full;
  }

  async remove(id: string, _actorId: string): Promise<void> {
    const issue = await this.issues.findOneOrFail({ where: { id } });
    await this.issues.deleteById(id);
    await this.board.emitToBoard(
      this.issues.orgId,
      issue.projectId,
      BoardEvent.IssueDeleted,
      { id },
    );
    await this.rag.remove(this.issues.orgId, 'issue', id);
  }

  // --- Labels on an issue (SRS: FR-CORE-7) ---

  async addLabel(issueId: string, labelId: string): Promise<Issue> {
    await this.issues.findOneOrFail({ where: { id: issueId } });
    await this.labels.findOneOrFail({ where: { id: labelId } });
    const existing = await this.issueLabels.findOne({
      where: { issueId, labelId },
    });
    if (!existing) {
      await this.issueLabels.save({ issueId, labelId });
    }
    return this.getWithLabels(issueId);
  }

  async removeLabel(issueId: string, labelId: string): Promise<Issue> {
    const link = await this.issueLabels.findOne({ where: { issueId, labelId } });
    if (link) {
      await this.issueLabels.deleteById(link.id);
    }
    return this.getWithLabels(issueId);
  }

  // --- Activity trail (SRS: FR-CORE-6) ---

  async listActivity(issueId: string): Promise<Activity[]> {
    await this.issues.findOneOrFail({ where: { id: issueId } });
    return this.activities.find({
      where: { issueId },
      order: { createdAt: 'ASC' },
    });
  }

  // --- internals ---

  private getWithLabels(id: string): Promise<Issue> {
    return this.issues.findOneOrFail({
      where: { id },
      relations: { labels: { label: true } },
    });
  }

  /** Position just past the last card in the target column. */
  private async nextPosition(
    projectId: string,
    status: Issue['status'],
  ): Promise<number> {
    const row = await this.issues
      .qb('i')
      .select('MAX(i.position)', 'max')
      .andWhere('i.project_id = :projectId', { projectId })
      .andWhere('i.status = :status', { status })
      .getRawOne<{ max: number | null }>();
    return (row?.max ?? 0) + POSITION_STEP;
  }

  private async assertLabelsExist(labelIds?: string[]): Promise<void> {
    for (const labelId of labelIds ?? []) {
      await this.labels.findOneOrFail({ where: { id: labelId } });
    }
  }

  private async setLabels(issueId: string, labelIds: string[]): Promise<void> {
    const unique = [...new Set(labelIds)];
    for (const labelId of unique) {
      await this.issueLabels.save({ issueId, labelId });
    }
  }

  private async record(
    issueId: string,
    actorId: string,
    changes: FieldChange[],
  ): Promise<void> {
    for (const c of changes) {
      await this.activities.save({
        issueId,
        actorId,
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
      });
    }
  }

  private change(
    field: string,
    oldValue: string | null,
    newValue: string | null,
  ): FieldChange {
    return { field, oldValue, newValue };
  }

  /** Notify the new assignee, and the assignee on a status change (FR-RT-6). */
  private async notifyOnChange(
    id: string,
    actorId: string,
    issue: Issue,
    changes: FieldChange[],
    assignedToUserId: string | null,
  ): Promise<void> {
    const orgId = this.issues.orgId;
    if (assignedToUserId) {
      await this.notifications.notify({
        orgId,
        recipientId: assignedToUserId,
        actorId,
        type: 'assigned',
        issueId: id,
        message: `assigned you to "${issue.title}"`,
      });
    }
    if (changes.some((c) => c.field === 'status') && issue.assigneeId) {
      const userId =
        assignedToUserId ?? (await this.resolveUserId(issue.assigneeId));
      if (userId) {
        await this.notifications.notify({
          orgId,
          recipientId: userId,
          actorId,
          type: 'status',
          issueId: id,
          message: `moved "${issue.title}" to ${issue.status}`,
        });
      }
    }
  }

  private async resolveUserId(membershipId: string): Promise<string | null> {
    const m = await this.memberships.findOne({ where: { id: membershipId } });
    return m?.userId ?? null;
  }

  private iso(value: Date | null): string | null {
    return value ? value.toISOString() : null;
  }
}
