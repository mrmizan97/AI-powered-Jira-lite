import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { redisConnectionOptions } from '../../core/redis/redis.module';
import { QueueMetricsService } from './queue-metrics.service';

/**
 * Queue plumbing (SRS: FR-PLAT-1). Configures BullMQ against Redis with sensible
 * default job options — retries with exponential backoff (NFR-REL-2) and
 * automatic cleanup of completed/failed jobs so Redis doesn't grow unbounded.
 * Feature modules add their own queues with `BullModule.registerQueue`.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: redisConnectionOptions(),
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 24 * 3600 },
        },
      }),
    }),
  ],
  providers: [QueueMetricsService],
  exports: [BullModule, QueueMetricsService],
})
export class JobsModule {}
