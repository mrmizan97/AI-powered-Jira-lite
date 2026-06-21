import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { AUDIT_JOB } from './audit-event';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';

/**
 * Unit tests for the audit service: events are enqueued with the eventId as the
 * idempotency key, enqueue failures never bubble up (best-effort), and queries
 * are scoped to one org.
 */
describe('AuditService', () => {
  let queue: { add: jest.Mock };
  let repo: { find: jest.Mock };
  let service: AuditService;

  beforeEach(() => {
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    repo = { find: jest.fn().mockResolvedValue([]) };
    service = new AuditService(
      queue as unknown as Queue,
      repo as unknown as Repository<AuditLog>,
    );
  });

  it('enqueues with the supplied eventId as the jobId (idempotency key)', async () => {
    await service.record({
      eventId: 'issue.created:i1',
      orgId: 'org-1',
      actorId: 'u1',
      action: 'issue.created',
    });

    expect(queue.add).toHaveBeenCalledWith(
      AUDIT_JOB,
      expect.objectContaining({ eventId: 'issue.created:i1', action: 'issue.created' }),
      { jobId: 'issue.created:i1' },
    );
  });

  it('generates an eventId when none is supplied', async () => {
    await service.record({ action: 'auth.login', actorId: 'u1' });

    const [, data, opts] = queue.add.mock.calls[0];
    expect(data.eventId).toBeTruthy();
    expect(opts.jobId).toBe(data.eventId);
  });

  it('never throws if enqueueing fails (audit is best-effort)', async () => {
    queue.add.mockRejectedValueOnce(new Error('redis down'));
    await expect(
      service.record({ action: 'issue.created' }),
    ).resolves.toBeUndefined();
  });

  it('scopes queries to the caller org and applies filters', async () => {
    await service.query('org-1', { action: 'issue.created', limit: 25 });

    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { orgId: 'org-1', action: 'issue.created' },
        order: { createdAt: 'DESC' },
        take: 25,
      }),
    );
  });
});
