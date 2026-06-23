import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { AgentAction } from '../../src/ai/agent/entities/agent-action.entity';
import { AiProviderConfig } from '../../src/ai/llm/entities/ai-provider-config.entity';
import { EmbeddingChunk } from '../../src/ai/rag/entities/embedding-chunk.entity';
import { buildDataSourceOptions } from '../../src/core/database/data-source.options';
import { RefreshToken } from '../../src/core/auth/entities/refresh-token.entity';
import { Invite } from '../../src/identity/entities/invite.entity';
import { Membership } from '../../src/identity/entities/membership.entity';
import { Organization } from '../../src/identity/entities/organization.entity';
import { TeamMember } from '../../src/identity/entities/team-member.entity';
import { Team } from '../../src/identity/entities/team.entity';
import { User } from '../../src/identity/entities/user.entity';
import { AuditLog } from '../../src/platform/audit/entities/audit-log.entity';
import { AiBudget } from '../../src/platform/metering/entities/ai-budget.entity';
import { UsageCounter } from '../../src/platform/metering/entities/usage-counter.entity';
import { Notification } from '../../src/realtime/notifications/entities/notification.entity';
import { Activity } from '../../src/tracker/entities/activity.entity';
import { Comment } from '../../src/tracker/entities/comment.entity';
import { Issue } from '../../src/tracker/entities/issue.entity';
import { IssueLabel } from '../../src/tracker/entities/issue-label.entity';
import { Label } from '../../src/tracker/entities/label.entity';
import { Project } from '../../src/tracker/entities/project.entity';
import { InitIdentity1718800000000 } from '../../src/core/database/migrations/1718800000000-InitIdentity';
import { InitTracker1718900000000 } from '../../src/core/database/migrations/1718900000000-InitTracker';
import { InitAudit1719000000000 } from '../../src/core/database/migrations/1719000000000-InitAudit';
import { AddDescriptionVersion1719100000000 } from '../../src/core/database/migrations/1719100000000-AddDescriptionVersion';
import { InitNotifications1719200000000 } from '../../src/core/database/migrations/1719200000000-InitNotifications';
import { InitAiProviderConfig1719300000000 } from '../../src/core/database/migrations/1719300000000-InitAiProviderConfig';
import { InitRagEmbeddings1719400000000 } from '../../src/core/database/migrations/1719400000000-InitRagEmbeddings';
import { InitAgentActions1719500000000 } from '../../src/core/database/migrations/1719500000000-InitAgentActions';
import { InitMetering1719600000000 } from '../../src/core/database/migrations/1719600000000-InitMetering';

/** Every entity and migration, so the test schema always matches production. */
const ENTITIES = [
  Organization,
  User,
  Membership,
  Team,
  TeamMember,
  Invite,
  RefreshToken,
  Project,
  Issue,
  Label,
  IssueLabel,
  Comment,
  Activity,
  AuditLog,
  Notification,
  AiProviderConfig,
  EmbeddingChunk,
  AgentAction,
  UsageCounter,
  AiBudget,
];
const MIGRATIONS = [
  InitIdentity1718800000000,
  InitTracker1718900000000,
  InitAudit1719000000000,
  AddDescriptionVersion1719100000000,
  InitNotifications1719200000000,
  InitAiProviderConfig1719300000000,
  InitRagEmbeddings1719400000000,
  InitAgentActions1719500000000,
  InitMetering1719600000000,
];

export interface TestApp {
  app: INestApplication;
  stop: () => Promise<void>;
}

/**
 * Boots the full app against real Postgres + Redis (Testcontainers). Starts the
 * containers, points the app at them via env (read live by Database/RedisModule),
 * runs the real migrations, then creates the Nest app with the same pipes and
 * versioning as production. Shared by every e2e so they stay consistent and the
 * app's Redis-backed plumbing (queue, health) is really exercised.
 */
export async function startTestApp(): Promise<TestApp> {
  // pgvector image so RAG migrations (CREATE EXTENSION vector) run in e2e.
  const pg = await new PostgreSqlContainer('pgvector/pgvector:pg16')
    .withDatabase('flowboard')
    .withUsername('flowboard')
    .withPassword('flowboard')
    .start();

  const redis: StartedTestContainer = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();

  process.env.DB_HOST = pg.getHost();
  process.env.DB_PORT = String(pg.getMappedPort(5432));
  process.env.DB_USERNAME = pg.getUsername();
  process.env.DB_PASSWORD = pg.getPassword();
  process.env.DB_NAME = pg.getDatabase();
  process.env.REDIS_HOST = redis.getHost();
  process.env.REDIS_PORT = String(redis.getMappedPort(6379));
  process.env.JWT_ACCESS_SECRET = 'test-access-secret';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
  process.env.JWT_ACCESS_TTL = '15m';
  process.env.JWT_REFRESH_TTL = '7d';
  // Single-process tests don't need cross-instance fan-out; skipping the Redis
  // adapter avoids extra connections that reject on shutdown.
  process.env.WS_DISABLE_REDIS_ADAPTER = '1';

  const migrationDs = new DataSource({
    ...buildDataSourceOptions(process.env),
    entities: ENTITIES,
    migrations: MIGRATIONS,
  });
  await migrationDs.initialize();
  await migrationDs.runMigrations();
  await migrationDs.destroy();

  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks(); // close Redis/BullMQ connections on app.close()
  await app.init();

  return {
    app,
    stop: async () => {
      // Graceful close: app.close() awaits the BullMQ workers' shutdown so their
      // blocking Redis connections close cleanly (no forceExit truncating them
      // into "Connection is closed" rejections).
      await app.close();
      await redis.stop();
      await pg.stop();
    },
  };
}
