import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Label } from '../../tracker/entities/label.entity';
import { LlmModule } from '../llm/llm.module';
import { PromptsModule } from '../prompts/prompts.module';
import { TriageController } from './triage.controller';
import { TriageService } from './triage.service';

/**
 * AI triage (M5, FR-AI-2) — advisory priority + label suggestions. Reads the
 * org's labels through a tenant-scoped repo so suggestions stay within the
 * tenant's own vocabulary.
 */
@Module({
  imports: [LlmModule, PromptsModule, TypeOrmModule.forFeature([Label])],
  controllers: [TriageController],
  providers: [TriageService, tenantRepositoryProvider(Label)],
  exports: [TriageService],
})
export class TriageModule {}
