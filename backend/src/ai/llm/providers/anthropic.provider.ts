import { Injectable } from '@nestjs/common';
import {
  ChatMessage,
  ChatOptions,
  ChatResult,
  LlmProviderAdapter,
  ResolvedLlmConfig,
} from '../llm.types';
import { LlmProvider } from '../provider.enum';
import { postJson } from './http.util';

interface AnthropicResponse {
  content?: { type: string; text?: string }[];
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

/**
 * Anthropic (Claude) adapter — talks to the Messages API directly.
 *
 * Note: current Claude models (Opus 4.8 / Sonnet 4.6 / Haiku 4.5) reject
 * sampling params, so `temperature` is intentionally NOT forwarded. The system
 * instruction is a top-level field, not a message.
 */
@Injectable()
export class AnthropicProvider implements LlmProviderAdapter {
  readonly provider = LlmProvider.Anthropic;
  readonly defaultModel = 'claude-opus-4-8';

  private baseUrl(config: ResolvedLlmConfig): string {
    return (config.baseUrl ?? 'https://api.anthropic.com').replace(/\/+$/, '');
  }

  async chat(
    messages: ChatMessage[],
    config: ResolvedLlmConfig,
    options: ChatOptions,
  ): Promise<ChatResult> {
    const model = options.model ?? config.model ?? this.defaultModel;
    const body = {
      model,
      max_tokens: options.maxTokens ?? 1024,
      ...(options.system ? { system: options.system } : {}),
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    };

    const json = await postJson<AnthropicResponse>(
      `${this.baseUrl(config)}/v1/messages`,
      {
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body,
      },
    );

    const text = (json.content ?? [])
      .filter((b) => b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('');

    return {
      text,
      provider: this.provider,
      model: json.model ?? model,
      usage: {
        inputTokens: json.usage?.input_tokens,
        outputTokens: json.usage?.output_tokens,
      },
    };
  }
}
