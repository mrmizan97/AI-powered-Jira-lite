import { Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Job, Queue } from 'bullmq';
import { QueryFailedError, Repository } from 'typeorm';
import { QueueMetricsService } from '../jobs/queue-metrics.service';
import { AUDIT_QUEUE, AuditEvent } from './audit-event';
import { AuditLog } from './entities/audit-log.entity';

/** Postgres unique-violation SQLSTATE. */
const UNIQUE_VIOLATION = '23505';

/**
 * Persists audit events off the queue (SRS: FR-PLAT-1/4, NFR-REL-2). Idempotent:
 * a retried job that re-inserts the same `event_id` hits the unique index and is
 * treated as already-done rather than an error. Any other failure is rethrown so
 * BullMQ retries with backoff.
 */
@Processor(AUDIT_QUEUE)
export class AuditProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(AuditProcessor.name);

  constructor(
    @InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>,
    @InjectQueue(AUDIT_QUEUE) private readonly queue: Queue,
    private readonly queueMetrics: QueueMetricsService,
  ) {
    super();
  }

  onModuleInit(): void {
    // Track this queue's depth in the Prometheus gauge.
    this.queueMetrics.register(this.queue);
  }

  async process(job: Job<AuditEvent>): Promise<void> {
    const e = job.data;
    try {
      // create()+save() takes a DeepPartial (the jsonb metadata types cleanly),
      // and with no id set it's a plain INSERT — so a duplicate event_id still
      // trips the unique index, which is what makes this idempotent.
      const row = this.repo.create({
        eventId: e.eventId,
        orgId: e.orgId ?? null,
        actorId: e.actorId ?? null,
        action: e.action,
        targetType: e.targetType ?? null,
        targetId: e.targetId ?? null,
        metadata: e.metadata ?? null,
      });
      await this.repo.save(row);
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err.driverError as { code?: string } | undefined)?.code ===
          UNIQUE_VIOLATION
      ) {
        // Already recorded by a prior attempt — nothing to do.
        this.logger.debug(`Audit event ${e.eventId} already recorded; skipping`);
        return;
      }
      throw err; // let BullMQ retry with backoff
    }
  }
}
