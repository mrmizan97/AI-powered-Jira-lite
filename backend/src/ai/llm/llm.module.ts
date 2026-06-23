import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { AiConfigController } from './ai-config.controller';
import { SecretCipher } from './crypto/secret-cipher';
import { AiProviderConfig } from './entities/ai-provider-config.entity';
import { LlmConfigService } from './llm-config.service';
import { LlmService } from './llm.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';
import { ProviderRegistry } from './providers/provider.registry';

/**
 * The provider-agnostic AI core (M5). Exposes a single {@link LlmService} that
 * later AI features (authoring, triage, RAG, agent) depend on, plus the
 * bring-your-own-key config endpoints. Adding a provider is one adapter class +
 * a line in {@link ProviderRegistry}.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AiProviderConfig])],
  controllers: [AiConfigController],
  providers: [
    tenantRepositoryProvider(AiProviderConfig),
    SecretCipher,
    AnthropicProvider,
    GeminiProvider,
    OpenAiCompatibleProvider,
    ProviderRegistry,
    LlmConfigService,
    LlmService,
  ],
  exports: [LlmService, LlmConfigService],
})
export class LlmModule {}
