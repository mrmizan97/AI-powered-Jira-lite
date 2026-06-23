import { BoardBroadcaster } from '../../realtime/board.broadcaster';
import { BoardEvent } from '../../realtime/board-events';
import { IssuePriority } from '../issue-priority.enum';
import { IssueStatus } from '../issue-status.enum';
import { IssuesService } from './issues.service';

/**
 * Pure-logic tests for the issue service: how a new card gets its board position,
 * what lands in the activity trail, and what gets broadcast. The tenant
 * repositories and the broadcaster are mocked, so this runs offline with no DB.
 */
describe('IssuesService', () => {
  // Minimal stand-ins for the tenant-scoped repos the service injects.
  const makeRepo = () => ({
    orgId: 'org-1',
    find: jest.fn(),
    findOne: jest.fn(),
    findOneOrFail: jest.fn(),
    save: jest.fn(),
    deleteById: jest.fn(),
    qb: jest.fn(),
  });

  let issues: ReturnType<typeof makeRepo>;
  let projects: ReturnType<typeof makeRepo>;
  let memberships: ReturnType<typeof makeRepo>;
  let labels: ReturnType<typeof makeRepo>;
  let issueLabels: ReturnType<typeof makeRepo>;
  let activities: ReturnType<typeof makeRepo>;
  let board: { emitToBoard: jest.Mock };
  let audit: { record: jest.Mock };
  let notifications: { notify: jest.Mock };
  let rag: { reindex: jest.Mock; remove: jest.Mock };
  let service: IssuesService;

  beforeEach(() => {
    issues = makeRepo();
    projects = makeRepo();
    memberships = makeRepo();
    labels = makeRepo();
    issueLabels = makeRepo();
    activities = makeRepo();
    board = { emitToBoard: jest.fn().mockResolvedValue(undefined) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    notifications = { notify: jest.fn().mockResolvedValue(undefined) };
    rag = {
      reindex: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    service = new IssuesService(
      issues as never,
      projects as never,
      memberships as never,
      labels as never,
      issueLabels as never,
      activities as never,
      board as unknown as BoardBroadcaster,
      audit as never,
      notifications as never,
      rag as never,
    );
  });

  describe('create', () => {
    beforeEach(() => {
      projects.findOneOrFail.mockResolvedValue({ id: 'p1' });
      // nextPosition() reads MAX(position) for the target column.
      issues.qb.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ max: 1000 }),
      });
      issues.save.mockResolvedValue({ id: 'i1', projectId: 'p1', title: 'Bug' });
      activities.save.mockResolvedValue({});
      // getWithLabels()
      issues.findOneOrFail.mockResolvedValue({
        id: 'i1',
        projectId: 'p1',
        title: 'Bug',
        status: IssueStatus.Todo,
      });
    });

    it('positions a new card past the last one in its column', async () => {
      await service.create('user-1', { projectId: 'p1', title: 'Bug' });
      expect(issues.save).toHaveBeenCalledWith(
        expect.objectContaining({ position: 2000 }),
      );
    });

    it('logs a "created" activity entry and broadcasts to the board', async () => {
      await service.create('user-1', { projectId: 'p1', title: 'Bug' });

      expect(activities.save).toHaveBeenCalledWith(
        expect.objectContaining({ field: 'created', actorId: 'user-1' }),
      );
      expect(board.emitToBoard).toHaveBeenCalledWith(
        'org-1',
        'p1',
        BoardEvent.IssueCreated,
        expect.objectContaining({ id: 'i1' }),
      );
      // Records a platform audit event with a stable, idempotent eventId.
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'issue.created',
          eventId: 'issue.created:i1',
          targetId: 'i1',
        }),
      );
    });
  });

  describe('update', () => {
    it('does nothing (no save, no broadcast) when no field actually changes', async () => {
      issues.findOneOrFail.mockResolvedValue({
        id: 'i1',
        projectId: 'p1',
        title: 'Same',
        status: IssueStatus.Todo,
      });

      await service.update('i1', 'user-1', { title: 'Same' });

      expect(issues.save).not.toHaveBeenCalled();
      expect(activities.save).not.toHaveBeenCalled();
      expect(board.emitToBoard).not.toHaveBeenCalled();
    });

    it('records each changed field and broadcasts an update', async () => {
      issues.findOneOrFail
        .mockResolvedValueOnce({
          id: 'i1',
          projectId: 'p1',
          title: 'Old',
          status: IssueStatus.Todo,
          priority: IssuePriority.Medium,
          assigneeId: null,
          dueDate: null,
        })
        .mockResolvedValueOnce({ id: 'i1', projectId: 'p1', title: 'New' });
      issues.save.mockResolvedValue({});
      activities.save.mockResolvedValue({});

      await service.update('i1', 'user-1', {
        title: 'New',
        priority: IssuePriority.High,
      });

      const loggedFields = activities.save.mock.calls.map((c) => c[0].field);
      expect(loggedFields).toEqual(
        expect.arrayContaining(['title', 'priority']),
      );
      expect(board.emitToBoard).toHaveBeenCalledWith(
        'org-1',
        'p1',
        BoardEvent.IssueUpdated,
        expect.anything(),
      );
    });
  });

  describe('editDescription', () => {
    it('rejects a stale base version (optimistic concurrency)', async () => {
      issues.findOneOrFail.mockResolvedValue({
        id: 'i1',
        projectId: 'p1',
        description: 'current',
        descriptionVersion: 4,
      });
      // Client based its edit on version 3, but we're already at 4.
      await expect(
        service.editDescription('i1', 'u1', 'new text', 3),
      ).rejects.toMatchObject({ status: 409 });
      expect(issues.save).not.toHaveBeenCalled();
    });

    it('saves, bumps the version and broadcasts on a fresh base version', async () => {
      issues.findOneOrFail
        .mockResolvedValueOnce({
          id: 'i1',
          projectId: 'p1',
          description: 'old',
          descriptionVersion: 4,
        })
        .mockResolvedValueOnce({
          id: 'i1',
          projectId: 'p1',
          description: 'new text',
          descriptionVersion: 5,
        });
      issues.save.mockResolvedValue({});
      activities.save.mockResolvedValue({});

      await service.editDescription('i1', 'u1', 'new text', 4);

      expect(issues.save).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'new text', descriptionVersion: 5 }),
      );
      expect(board.emitToBoard).toHaveBeenCalledWith(
        'org-1',
        'p1',
        BoardEvent.DescriptionUpdated,
        expect.objectContaining({ issueId: 'i1', version: 5 }),
      );
    });
  });

  describe('move', () => {
    it('logs a status change and broadcasts the new position', async () => {
      issues.findOneOrFail
        .mockResolvedValueOnce({
          id: 'i1',
          projectId: 'p1',
          status: IssueStatus.Todo,
          position: 1000,
        })
        .mockResolvedValueOnce({
          id: 'i1',
          projectId: 'p1',
          status: IssueStatus.Done,
          position: 50,
        });
      issues.save.mockResolvedValue({});
      activities.save.mockResolvedValue({});

      await service.move('i1', 'user-1', {
        status: IssueStatus.Done,
        position: 50,
      });

      expect(activities.save).toHaveBeenCalledWith(
        expect.objectContaining({
          field: 'status',
          oldValue: IssueStatus.Todo,
          newValue: IssueStatus.Done,
        }),
      );
      expect(board.emitToBoard).toHaveBeenCalledWith(
        'org-1',
        'p1',
        BoardEvent.IssueMoved,
        expect.objectContaining({ id: 'i1', position: 50 }),
      );
    });
  });
});
