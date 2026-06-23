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

interface OpenAiResponse {
  choices?: { message?: { content?: string } }[];
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * OpenAI-compatible adapter — the `/chat/completions` shape. One adapter covers
 * OpenAI plus every service that speaks the same protocol via a custom base URL:
 * Groq, OpenRouter, Together, a local Ollama (`http://localhost:11434/v1`), etc.
 * This is the "any other token" escape hatch.
 */
@Injectable()
export class OpenAiCompatibleProvider implements LlmProviderAdapter {
  readonly provider = LlmProvider.OpenAiCompatible;
  readonly defaultModel = 'gpt-4o-mini';

  private baseUrl(config: ResolvedLlmConfig): string {
    return (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  }

  async chat(
    messages: ChatMessage[],
    config: ResolvedLlmConfig,
    options: ChatOptions,
  ): Promise<ChatResult> {
    const model = options.model ?? config.model ?? this.defaultModel;
    const chatMessages = [
      ...(options.system
        ? [{ role: 'system' as const, content: options.system }]
        : []),
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const body = {
      model,
      messages: chatMessages,
      max_tokens: options.maxTokens ?? 1024,
      ...(options.temperature !== undefined
        ? { temperature: options.temperature }
        : {}),
    };

    const json = await postJson<OpenAiResponse>(
      `${this.baseUrl(config)}/chat/completions`,
      {
        headers: { authorization: `Bearer ${config.apiKey}` },
        body,
      },
    );

    return {
      text: json.choices?.[0]?.message?.content ?? '',
      provider: this.provider,
      model: json.model ?? model,
      usage: {
        inputTokens: json.usage?.prompt_tokens,
        outputTokens: json.usage?.completion_tokens,
      },
    };
  }
}
