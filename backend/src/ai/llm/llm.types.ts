import { LlmProvider } from './provider.enum';

/** A single chat turn. `system` is normalised out into ChatOptions.system. */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Per-call knobs. Providers ignore what they don't support. */
export interface ChatOptions {
  /** Overrides the resolved model for this one call. */
  model?: string;
  maxTokens?: number;
  /** System / developer instruction. */
  system?: string;
  /**
   * Sampling temperature. Honoured by providers that accept it; deliberately
   * NOT sent to Anthropic models that reject sampling params (e.g. Opus 4.8).
   */
  temperature?: number;
}

/** Normalised result, identical shape regardless of provider. */
export interface ChatResult {
  text: string;
  provider: LlmProvider;
  model: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

/**
 * A fully-resolved provider configuration: which provider, the (decrypted) key,
 * the model to use, and an optional base URL. Produced by LlmConfigService from
 * either the tenant's stored config or the global env fallback.
 */
export interface ResolvedLlmConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  /** Where this config came from — handy for diagnostics. */
  source: 'tenant' | 'global';
}

/**
 * The one interface every provider adapter implements. Adding a new provider is
 * a new class that implements this plus an entry in the registry — nothing else
 * in the AI layer changes.
 */
export interface LlmProviderAdapter {
  readonly provider: LlmProvider;
  /** Model used when neither the tenant config nor the call specifies one. */
  readonly defaultModel: string;
  chat(
    messages: ChatMessage[],
    config: ResolvedLlmConfig,
    options: ChatOptions,
  ): Promise<ChatResult>;
}
