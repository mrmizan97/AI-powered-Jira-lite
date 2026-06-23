import { Module } from '@nestjs/common';
import { PromptRegistry } from './prompt-registry';

/**
 * The versioned prompt registry (M5, FR-AI-8). A tiny, dependency-free module so
 * any AI feature can depend on it without pulling in the provider stack.
 */
@Module({
  providers: [PromptRegistry],
  exports: [PromptRegistry],
})
export class PromptsModule {}
