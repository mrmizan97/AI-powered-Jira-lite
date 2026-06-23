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

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
  }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

/**
 * Google Gemini adapter — Generative Language API `generateContent`.
 *
 * Gemini uses roles `user` / `model` (assistant → model) and carries the system
 * prompt as a separate `systemInstruction`. The key goes in the query string.
 */
@Injectable()
export class GeminiProvider implements LlmProviderAdapter {
  readonly provider = LlmProvider.Gemini;
  readonly defaultModel = 'gemini-1.5-flash';

  private baseUrl(config: ResolvedLlmConfig): string {
    return (
      config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'
    ).replace(/\/+$/, '');
  }

  async chat(
    messages: ChatMessage[],
    config: ResolvedLlmConfig,
    options: ChatOptions,
  ): Promise<ChatResult> {
    const model = options.model ?? config.model ?? this.defaultModel;
    const body = {
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      ...(options.system
        ? { systemInstruction: { parts: [{ text: options.system }] } }
        : {}),
      generationConfig: {
        maxOutputTokens: options.maxTokens ?? 1024,
        ...(options.temperature !== undefined
          ? { temperature: options.temperature }
          : {}),
      },
    };

    const url = `${this.baseUrl(config)}/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const json = await postJson<GeminiResponse>(url, { body });

    const text = (json.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('');

    return {
      text,
      provider: this.provider,
      model,
      usage: {
        inputTokens: json.usageMetadata?.promptTokenCount,
        outputTokens: json.usageMetadata?.candidatesTokenCount,
      },
    };
  }
}
