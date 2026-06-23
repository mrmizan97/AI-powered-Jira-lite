import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { AiBudgetService } from '../../platform/metering/ai-budget.service';
import { MeteringService } from '../../platform/metering/metering.service';
import { LlmConfigService } from './llm-config.service';
import { ChatMessage, ChatOptions, ChatResult } from './llm.types';
import { LlmProvider } from './provider.enum';
import { ProviderHttpError } from './providers/http.util';
import { ProviderRegistry } from './providers/provider.registry';

export interface LlmTestResult {
  ok: boolean;
  provider: LlmProvider;
  model: string;
  source: 'tenant' | 'global';
  sample?: string;
}

/** Tunables for the resilience wrapper around a provider call. */
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 250;

/**
 * The single entry point the rest of the app uses to talk to an LLM (M5,
 * FR-AI-5/6). It resolves the current tenant's provider + key, dispatches to the
 * matching adapter with retry/backoff on transient failures, and turns
 * provider/transport failures into a clean, graceful error rather than leaking
 * provider internals. {@link completeJson} adds structured-output parsing on top
 * for the authoring/triage features.
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(
    private readonly config: LlmConfigService,
    private readonly registry: ProviderRegistry,
    private readonly tenant: TenantContext,
    private readonly metering: MeteringService,
    private readonly budget: AiBudgetService,
  ) {}

  async chat(
    messages: ChatMessage[],
    options: ChatOptions = {},
  ): Promise<ChatResult> {
    const orgId = this.tenant.orgId;
    // Enforce the tenant's AI budget before spending any tokens (FR-PLAT-3).
    await this.budget.assertWithinBudget(orgId);
    void this.recordActive(orgId);

    const resolved = await this.config.resolve();
    const adapter = this.registry.get(resolved.provider);
    let lastErr: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const result = await adapter.chat(messages, resolved, options);
        await this.meter(orgId, result);
        return result;
      } catch (err) {
        lastErr = err;
        if (attempt < MAX_ATTEMPTS && this.isRetryable(err)) {
          const delay = BASE_BACKOFF_MS * 2 ** (attempt - 1);
          this.logger.warn(
            `AI provider "${resolved.provider}" transient failure (attempt ${attempt}/${MAX_ATTEMPTS}); retrying in ${delay}ms`,
          );
          await this.sleep(delay);
          continue;
        }
        break;
      }
    }
    this.fail(resolved.provider, lastErr);
  }

  /**
   * Run a prompt and parse the model's reply as JSON of shape `T`. Used by the
   * authoring and triage features, which need structured output. Tolerant of
   * Markdown code fences and leading/trailing prose; throws 503 if the model
   * doesn't return parseable JSON.
   */
  async completeJson<T>(
    prompt: string,
    options: ChatOptions = {},
  ): Promise<T> {
    const result = await this.chat([{ role: 'user', content: prompt }], {
      maxTokens: 1024,
      ...options,
    });
    const json = this.extractJson(result.text);
    if (json === null) {
      this.logger.warn(
        `AI returned no parseable JSON: ${result.text.slice(0, 200)}`,
      );
      throw new ServiceUnavailableException(
        'The AI returned an unexpected response. Please try again.',
      );
    }
    return json as T;
  }

  /** Cheap round-trip to confirm the configured provider + key actually work. */
  async test(): Promise<LlmTestResult> {
    const resolved = await this.config.resolve();
    const result = await this.chat(
      [{ role: 'user', content: 'Reply with the single word: pong.' }],
      { maxTokens: 16 },
    );
    return {
      ok: true,
      provider: resolved.provider,
      model: result.model,
      source: resolved.source,
      sample: result.text.trim().slice(0, 80),
    };
  }

  /** Pulls the first JSON object/array out of a model reply, fences and all. */
  private extractJson(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : text).trim();
    const start = candidate.search(/[[{]/);
    if (start === -1) return null;
    const end = Math.max(
      candidate.lastIndexOf('}'),
      candidate.lastIndexOf(']'),
    );
    if (end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }

  /** Record token spend for this call — best-effort, never fails the call. */
  private async meter(orgId: string, result: ChatResult): Promise<void> {
    const tokens =
      (result.usage?.inputTokens ?? 0) + (result.usage?.outputTokens ?? 0);
    try {
      await this.metering.recordTokens(orgId, tokens);
    } catch (err) {
      this.logger.warn(`Failed to record AI usage: ${(err as Error).message}`);
    }
  }

  /** Mark the acting user active this period — best-effort. */
  private async recordActive(orgId: string): Promise<void> {
    try {
      await this.metering.recordActiveUser(orgId, this.tenant.userId);
    } catch {
      /* a metering hiccup must never break an AI call */
    }
  }

  /** Retry only transient transport/server faults — never client (4xx) errors. */
  private isRetryable(err: unknown): boolean {
    if (err instanceof ProviderHttpError) {
      return err.status === 429 || err.status >= 500;
    }
    // AbortError (timeout) and network/fetch failures are transient.
    return err instanceof Error;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Normalises adapter errors into a 503 so AI features degrade gracefully. */
  private fail(provider: LlmProvider, err: unknown): never {
    if (err instanceof ProviderHttpError) {
      this.logger.warn(
        `AI provider "${provider}" returned ${err.status}: ${JSON.stringify(
          err.body,
        ).slice(0, 300)}`,
      );
      throw new ServiceUnavailableException(
        `AI provider "${provider}" rejected the request (HTTP ${err.status}). Check the API key and model.`,
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    this.logger.error(`AI provider "${provider}" call failed: ${message}`);
    throw new ServiceUnavailableException(
      `AI provider "${provider}" is unavailable right now. Please try again later.`,
    );
  }
}
