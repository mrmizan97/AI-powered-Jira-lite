import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AgentModule } from './ai/agent/agent.module';
import { AuthoringModule } from './ai/authoring/authoring.module';
import { LlmModule } from './ai/llm/llm.module';
import { RagModule } from './ai/rag/rag.module';
import { TriageModule } from './ai/triage/triage.module';
import { AuthModule } from './core/auth/auth.module';
import { ConfigModule } from './core/config/config.module';
import { DatabaseModule } from './core/database/database.module';
import { LoggerModule } from './core/logger/logger.module';
import { RedisModule } from './core/redis/redis.module';
import { TenancyModule } from './core/tenancy/tenancy.module';
import { HealthModule } from './health/health.module';
import { InvitesModule } from './identity/invites/invites.module';
import { MembersModule } from './identity/members/members.module';
import { OrgsModule } from './identity/orgs/orgs.module';
import { TeamsModule } from './identity/teams/teams.module';
import { MetricsModule } from './observability/metrics.module';
import { AuditModule } from './platform/audit/audit.module';
import { JobsModule } from './platform/jobs/jobs.module';
import { MeteringModule } from './platform/metering/metering.module';
import { NotificationsModule } from './realtime/notifications/notifications.module';
import { CommentsModule } from './tracker/comments/comments.module';
import { IssuesModule } from './tracker/issues/issues.module';
import { LabelsModule } from './tracker/labels/labels.module';
import { ProjectsModule } from './tracker/projects/projects.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    DatabaseModule,
    RedisModule,
    TenancyModule,
    // Platform plumbing (M3): queue must load before modules that register queues
    JobsModule,
    AuditModule,
    // Usage metering + AI budgets (M8); global so the AI chokepoint can use it
    MeteringModule,
    // Identity & access (M1)
    AuthModule,
    OrgsModule,
    MembersModule,
    TeamsModule,
    InvitesModule,
    // Core tracker (M2)
    ProjectsModule,
    IssuesModule,
    CommentsModule,
    LabelsModule,
    // Realtime collaboration (M4)
    NotificationsModule,
    // AI (M5) — provider-agnostic LLM core + bring-your-own-key config,
    // issue authoring, advisory triage, per-tenant RAG, and the RBAC-aware agent
    LlmModule,
    AuthoringModule,
    TriageModule,
    RagModule,
    AgentModule,
    // Platform
    HealthModule,
    MetricsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
