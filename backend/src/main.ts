import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './core/errors/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);

  // Structured logging (replaces the default Nest logger).
  app.useLogger(app.get(Logger));

  // Allow the browser frontend to call the API cross-origin (FR-API).
  app.enableCors({
    origin: (config.get<string>('CORS_ORIGIN') ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim()),
    credentials: true,
  });

  // URI-based API versioning -> /v1/... (health & metrics are version-neutral).
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Validate + transform all incoming DTOs; strip unknown props (FR-API-2).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Consistent error envelope for every thrown error (FR-API-2).
  app.useGlobalFilters(new AllExceptionsFilter());

  // OpenAPI / Swagger at /docs (FR-API-1).
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Flowboard API')
    .setDescription('Multi-tenant Jira-lite tracker — API documentation')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  const port = config.get<number>('PORT') ?? 3001;
  await app.listen(port);
  const logger = app.get(Logger);
  logger.log(`Flowboard API listening on http://localhost:${port} (docs at /docs)`);
}

void bootstrap();
