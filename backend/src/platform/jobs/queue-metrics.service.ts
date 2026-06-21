import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Gauge, register } from 'prom-client';

/** How often queue depth is sampled into the gauge. */
const SAMPLE_INTERVAL_MS = 10_000;

/**
 * Exposes BullMQ queue depth as a Prometheus gauge (SRS: observability across
 * the queue). Feature modules register their queues; the gauge is sampled on a
 * timer and scraped at /metrics as `bullmq_queue_jobs{queue,state}`.
 */
@Injectable()
export class QueueMetricsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueMetricsService.name);
  private readonly queues: Queue[] = [];
  private readonly gauge: Gauge<string>;
  private timer?: NodeJS.Timeout;

  constructor() {
    // Reuse the metric if it already exists (hot-reload / repeated module init),
    // since prom-client throws on a duplicate registration.
    this.gauge =
      (register.getSingleMetric('bullmq_queue_jobs') as Gauge<string>) ??
      new Gauge({
        name: 'bullmq_queue_jobs',
        help: 'Number of BullMQ jobs by queue and state',
        labelNames: ['queue', 'state'],
      });
  }

  /** Called by a queue's owning module so its depth is tracked. */
  register(queue: Queue): void {
    this.queues.push(queue);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.sample();
    }, SAMPLE_INTERVAL_MS);
    // Don't keep the process alive just for metrics sampling.
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Read counts for every registered queue into the gauge. Exposed for tests. */
  async sample(): Promise<void> {
    for (const queue of this.queues) {
      try {
        const counts = await queue.getJobCounts(
          'waiting',
          'active',
          'completed',
          'failed',
          'delayed',
        );
        for (const [state, value] of Object.entries(counts)) {
          this.gauge.set({ queue: queue.name, state }, value);
        }
      } catch (err) {
        this.logger.debug(
          `Failed to sample queue ${queue.name}: ${(err as Error).message}`,
        );
      }
    }
  }
}
