import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

/**
 * Worker entrypoint (SRS: FR-PLAT-1 — the "worker node"). Boots the app as a
 * standalone context (no HTTP server), so BullMQ processors run without serving
 * traffic. Run alongside the API with `node dist/worker.js` to scale jobs
 * independently; set APP_ROLE=worker on this process and APP_ROLE=api on the API.
 */
async function bootstrapWorker() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks(); // so queues/Redis close cleanly on SIGTERM

  const logger = app.get(Logger);
  logger.log('Flowboard worker started — processing queues');
}

void bootstrapWorker();
