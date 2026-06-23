import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { IssuesModule } from '../../tracker/issues/issues.module';
import { LlmModule } from '../llm/llm.module';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';
import { AgentToolExecutor } from './agent-tools';
import { AgentAction } from './entities/agent-action.entity';

/**
 * RBAC-aware agent (M7, FR-AI-4). Reuses {@link IssuesModule}'s service so agent
 * actions take the same audited, broadcast, re-indexed path as human ones, and
 * records every tool attempt in the agent_actions table.
 */
@Module({
  imports: [
    LlmModule,
    IssuesModule,
    TypeOrmModule.forFeature([AgentAction]),
  ],
  controllers: [AgentController],
  providers: [
    AgentService,
    AgentToolExecutor,
    tenantRepositoryProvider(AgentAction),
  ],
})
export class AgentModule {}
