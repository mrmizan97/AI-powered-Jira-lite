import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { FindOptionsWhere, Repository } from 'typeorm';
import { AUDIT_JOB, AUDIT_QUEUE, AuditEvent } from './audit-event';
import { QueryAuditDto } from './dto/query-audit.dto';
import { AuditLog } from './entities/audit-log.entity';

/**
 * Records platform audit events (SRS: FR-PLAT-4). Writes go through the queue so
 * the request path never waits on (or fails because of) the audit write — the
 * processor persists them with retries. `record` is best-effort by design:
 * losing the ability to enqueue must not crash the action being audited.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectQueue(AUDIT_QUEUE) private readonly queue: Queue,
    @InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>,
  ) {}

  /** Enqueue an audit event. The jobId is the idempotency key (NFR-REL-2). */
  async record(event: AuditEvent): Promise<void> {
    const eventId = event.eventId ?? randomUUID();
    try {
      await this.queue.add(
        AUDIT_JOB,
        { ...event, eventId },
        { jobId: eventId },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to enqueue audit event ${event.action}: ${(err as Error).message}`,
      );
    }
  }

  /** Admin query over an org's audit trail (most recent first). */
  query(orgId: string, filter: QueryAuditDto): Promise<AuditLog[]> {
    const where: FindOptionsWhere<AuditLog> = { orgId };
    if (filter.action) where.action = filter.action;
    if (filter.actorId) where.actorId = filter.actorId;
    return this.repo.find({
      where,
      order: { createdAt: 'DESC' },
      take: filter.limit,
    });
  }
}
