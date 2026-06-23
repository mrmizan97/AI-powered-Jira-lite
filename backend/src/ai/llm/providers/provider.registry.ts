import { Injectable } from '@nestjs/common';
import { LlmProviderAdapter } from '../llm.types';
import { LlmProvider } from '../provider.enum';
import { AnthropicProvider } from './anthropic.provider';
import { GeminiProvider } from './gemini.provider';
import { OpenAiCompatibleProvider } from './openai-compatible.provider';

/**
 * Maps a {@link LlmProvider} to its adapter. Adding a provider = add an adapter
 * class and one line here; the rest of the AI layer is untouched.
 */
@Injectable()
export class ProviderRegistry {
  private readonly adapters: Map<LlmProvider, LlmProviderAdapter>;

  constructor(
    anthropic: AnthropicProvider,
    gemini: GeminiProvider,
    openai: OpenAiCompatibleProvider,
  ) {
    const all: LlmProviderAdapter[] = [anthropic, gemini, openai];
    this.adapters = new Map(all.map((a) => [a.provider, a]));
  }

  get(provider: LlmProvider): LlmProviderAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new Error(`No adapter registered for provider "${provider}"`);
    }
    return adapter;
  }

  /** The model used when no override is configured, per provider. */
  defaultModelFor(provider: LlmProvider): string {
    return this.get(provider).defaultModel;
  }
}
