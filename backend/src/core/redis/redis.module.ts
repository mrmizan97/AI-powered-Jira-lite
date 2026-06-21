import { Global, Logger, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';
import { RedisHealthIndicator } from './redis.health';
import { RedisService } from './redis.service';

/**
 * Shared Redis access (M3). Provides one long-lived ioredis client for cache and
 * general commands; BullMQ and the socket.io pub/sub adapter manage their own
 * connections (a subscriber connection can't also issue normal commands), built
 * from {@link redisConnectionOptions}.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: () => {
        const client = new Redis(redisConnectionOptions());
        // ioredis emits 'error' on every connection hiccup; without a listener
        // that becomes an unhandled error. Log it and let ioredis reconnect.
        const logger = new Logger('Redis');
        client.on('error', (err: Error) =>
          logger.debug(`Redis client error: ${err.message}`),
        );
        return client;
      },
    },
    RedisService,
    RedisHealthIndicator,
  ],
  exports: [REDIS_CLIENT, RedisService, RedisHealthIndicator],
})
export class RedisModule {}

/**
 * Connection options shared by the cache client, BullMQ, and the WS adapter.
 * Reads live process.env (not a snapshotted ConfigService) for the same reason
 * DatabaseModule does — so a port set just before boot (the Testcontainers e2e)
 * is honoured. ConfigModule has already populated/validated these by boot time.
 */
export function redisConnectionOptions(env: NodeJS.ProcessEnv = process.env) {
  const password = env.REDIS_PASSWORD;
  return {
    host: env.REDIS_HOST ?? 'localhost',
    port: parseInt(env.REDIS_PORT ?? '6379', 10),
    password: password ? password : undefined,
    // BullMQ requires this to be null; harmless for the cache client and keeps
    // a single, consistent connection profile across the app.
    maxRetriesPerRequest: null as number | null,
  };
}
