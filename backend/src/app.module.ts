import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './core/auth/auth.module';
import { ConfigModule } from './core/config/config.module';
import { DatabaseModule } from './core/database/database.module';
import { LoggerModule } from './core/logger/logger.module';
import { TenancyModule } from './core/tenancy/tenancy.module';
import { HealthModule } from './health/health.module';
import { InvitesModule } from './identity/invites/invites.module';
import { MembersModule } from './identity/members/members.module';
import { OrgsModule } from './identity/orgs/orgs.module';
import { TeamsModule } from './identity/teams/teams.module';
import { MetricsModule } from './observability/metrics.module';
import { CommentsModule } from './tracker/comments/comments.module';
import { IssuesModule } from './tracker/issues/issues.module';
import { LabelsModule } from './tracker/labels/labels.module';
import { ProjectsModule } from './tracker/projects/projects.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    DatabaseModule,
    TenancyModule,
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
    // Platform
    HealthModule,
    MetricsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
