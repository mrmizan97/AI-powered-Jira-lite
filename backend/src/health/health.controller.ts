import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckError,
  HealthCheckService,
  HealthIndicatorResult,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { RedisHealthIndicator } from '../core/redis/redis.health';
import { AUDIT_QUEUE } from '../platform/audit/audit-event';

/**
 * Liveness/readiness (SRS: NFR-REL-3 — covers DB, Redis, and the queue).
 * Version-neutral so it sits at /health, not /v1/health.
 */
@ApiTags('health')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    @InjectQueue(AUDIT_QUEUE) private readonly auditQueue: Queue,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.db.pingCheck('database'),
      () => this.redis.pingCheck('redis'),
      () => this.queueCheck('queue'),
    ]);
  }

  /** The queue is healthy if BullMQ can read its counts from Redis. */
  private async queueCheck(key: string): Promise<HealthIndicatorResult> {
    try {
      await this.auditQueue.getJobCounts('waiting', 'active');
      return { [key]: { status: 'up' } };
    } catch (err) {
      throw new HealthCheckError('Queue check failed', {
        [key]: { status: 'down', message: (err as Error).message },
      });
    }
  }
}
