import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RagModule } from '../../ai/rag/rag.module';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Membership } from '../../identity/entities/membership.entity';
import { AuditModule } from '../../platform/audit/audit.module';
import { NotificationsModule } from '../../realtime/notifications/notifications.module';
import { RealtimeModule } from '../../realtime/realtime.module';
import { Activity } from '../entities/activity.entity';
import { Issue } from '../entities/issue.entity';
import { IssueLabel } from '../entities/issue-label.entity';
import { Label } from '../entities/label.entity';
import { Project } from '../entities/project.entity';
import { IssuesController } from './issues.controller';
import { IssuesService } from './issues.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Issue,
      Project,
      Membership,
      Label,
      IssueLabel,
      Activity,
    ]),
    RealtimeModule,
    AuditModule,
    NotificationsModule,
    RagModule,
  ],
  controllers: [IssuesController],
  providers: [
    IssuesService,
    tenantRepositoryProvider(Issue),
    tenantRepositoryProvider(Project),
    tenantRepositoryProvider(Membership),
    tenantRepositoryProvider(Label),
    tenantRepositoryProvider(IssueLabel),
    tenantRepositoryProvider(Activity),
  ],
  // Exported so the RBAC-aware agent (M7) can drive issue actions through the
  // same audited/broadcast/re-indexed service path as human callers.
  exports: [IssuesService],
})
export class IssuesModule {}
