import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';

/**
 * Structured logging via Pino (SRS: NFR-OBS-1). Pretty in dev, JSON in prod.
 * Each request gets a request id, available on the log context.
 */
@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          level: config.get<string>('LOG_LEVEL') ?? 'info',
          genReqId: (req) =>
            (req.headers['x-request-id'] as string) ??
            // simple per-request id without Date.now/Math.random concerns at runtime
            `${req.method}-${req.url}-${process.hrtime.bigint()}`,
          transport:
            config.get<string>('NODE_ENV') === 'production'
              ? undefined
              : {
                  target: 'pino-pretty',
                  options: { singleLine: true, colorize: true },
                },
          redact: ['req.headers.authorization', 'req.headers.cookie'],
        },
      }),
    }),
  ],
})
export class LoggerModule {}
