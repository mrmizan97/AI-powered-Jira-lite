import { NotFoundException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';
import { NOTIFY_JOB } from './notification-event';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let queue: { add: jest.Mock };
  let repo: { find: jest.Mock; count: jest.Mock; findOne: jest.Mock; save: jest.Mock; update: jest.Mock };
  let service: NotificationsService;

  beforeEach(() => {
    queue = { add: jest.fn().mockResolvedValue(undefined) };
    repo = {
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue(undefined),
    };
    service = new NotificationsService(
      queue as unknown as Queue,
      repo as unknown as Repository<Notification>,
    );
  });

  it('enqueues a delivery job keyed by eventId', async () => {
    await service.notify({
      orgId: 'o1',
      recipientId: 'u2',
      actorId: 'u1',
      type: 'assigned',
      message: 'hi',
    });
    const [name, , opts] = queue.add.mock.calls[0];
    expect(name).toBe(NOTIFY_JOB);
    expect(opts.jobId).toBeTruthy();
  });

  it('does not notify a user about their own action', async () => {
    await service.notify({
      orgId: 'o1',
      recipientId: 'u1',
      actorId: 'u1',
      type: 'status',
      message: 'self',
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('never throws if the queue is down (best-effort)', async () => {
    queue.add.mockRejectedValueOnce(new Error('redis down'));
    await expect(
      service.notify({ orgId: 'o1', recipientId: 'u2', type: 'mention', message: 'x' }),
    ).resolves.toBeUndefined();
  });

  it('scopes list to the org and recipient', async () => {
    await service.list('o1', 'u2', 10);
    expect(repo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { orgId: 'o1', recipientId: 'u2' },
        take: 10,
      }),
    );
  });

  it('404s marking a notification that is not the caller’s', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.markRead('o1', 'u2', 'n1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
