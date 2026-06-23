import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module';
import { PromptsModule } from '../prompts/prompts.module';
import { AuthoringController } from './authoring.controller';
import { AuthoringService } from './authoring.service';

/**
 * AI issue authoring (M5, FR-AI-1) — draft a full issue from a one-liner. Builds
 * on the provider-agnostic {@link LlmModule} and the versioned prompt registry.
 */
@Module({
  imports: [LlmModule, PromptsModule],
  controllers: [AuthoringController],
  providers: [AuthoringService],
  exports: [AuthoringService],
})
export class AuthoringModule {}
