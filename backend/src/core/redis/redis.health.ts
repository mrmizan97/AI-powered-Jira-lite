import { Inject, Injectable } from '@nestjs/common';
import {
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheckError,
} from '@nestjs/terminus';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';

/**
 * Terminus indicator that pings Redis (SRS: NFR-REL-3 — health must cover Redis).
 * Terminus ships no Redis check out of the box, so this is the small custom one.
 */
@Injectable()
export class RedisHealthIndicator extends HealthIndicator {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {
    super();
  }

  async pingCheck(key = 'redis'): Promise<HealthIndicatorResult> {
    try {
      const pong = await this.client.ping();
      if (pong !== 'PONG') {
        throw new Error(`unexpected ping reply: ${pong}`);
      }
      return this.getStatus(key, true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unreachable';
      throw new HealthCheckError(
        'Redis check failed',
        this.getStatus(key, false, { message }),
      );
    }
  }
}
