import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TerminusModule } from '@nestjs/terminus';
import { AUDIT_QUEUE } from '../platform/audit/audit-event';
import { HealthController } from './health.controller';

/**
 * RedisModule is global, so RedisHealthIndicator is available without importing
 * it here; we register the audit queue so the health check can probe it too.
 */
@Module({
  imports: [TerminusModule, BullModule.registerQueue({ name: AUDIT_QUEUE })],
  controllers: [HealthController],
})
export class HealthModule {}
