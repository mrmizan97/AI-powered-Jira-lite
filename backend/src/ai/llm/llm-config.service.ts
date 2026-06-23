import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueryFailedError } from 'typeorm';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { SecretCipher } from './crypto/secret-cipher';
import { AiProviderConfig } from './entities/ai-provider-config.entity';
import { ResolvedLlmConfig } from './llm.types';
import { LlmProvider } from './provider.enum';
import { ProviderRegistry } from './providers/provider.registry';
import { UpsertAiProviderConfigDto } from './dto/upsert-ai-provider-config.dto';

/** Client-safe view of an org's AI config — never includes the key itself. */
export interface AiProviderConfigView {
  configured: boolean;
  provider?: LlmProvider;
  model?: string | null;
  baseUrl?: string | null;
  /** Last 4 chars of the stored key, for "is this the right key?" checks. */
  keyHint?: string;
  source: 'tenant' | 'global' | 'none';
}

/**
 * Resolves which provider/key/model to use for the current tenant, and manages
 * the tenant's bring-your-own-key config. Resolution order: the org's stored
 * config first, then the global env fallback, else a clear "not configured"
 * error so AI features degrade gracefully instead of throwing opaquely.
 */
@Injectable()
export class LlmConfigService {
  constructor(
    @InjectTenantRepo(AiProviderConfig)
    private readonly configs: TenantScopedRepository<AiProviderConfig>,
    private readonly cipher: SecretCipher,
    private readonly env: ConfigService,
    private readonly registry: ProviderRegistry,
  ) {}

  /** The full resolved config (with decrypted key) used to make a call. */
  async resolve(): Promise<ResolvedLlmConfig> {
    const tenant = await this.configs.findOne({
      where: {} as never,
    });
    if (tenant) {
      return {
        provider: tenant.provider,
        apiKey: this.cipher.decrypt(tenant.apiKeyCipher),
        model: tenant.model ?? this.registry.defaultModelFor(tenant.provider),
        baseUrl: tenant.baseUrl ?? undefined,
        source: 'tenant',
      };
    }

    const global = this.resolveGlobal();
    if (global) return global;

    throw new ServiceUnavailableException(
      'No AI provider configured for this organization. An Owner or Admin can set one at PUT /v1/ai/config.',
    );
  }

  /** Reads the global env fallback, or null if none is configured. */
  private resolveGlobal(): ResolvedLlmConfig | null {
    const provider = this.env.get<LlmProvider>('LLM_PROVIDER');
    if (!provider) return null;

    const apiKey = this.globalKeyFor(provider);
    if (!apiKey) return null;

    const override = this.env.get<string>('LLM_DEFAULT_MODEL');
    return {
      provider,
      apiKey,
      model: override || this.registry.defaultModelFor(provider),
      baseUrl:
        provider === LlmProvider.OpenAiCompatible
          ? this.env.get<string>('OPENAI_BASE_URL')
          : undefined,
      source: 'global',
    };
  }

  private globalKeyFor(provider: LlmProvider): string | undefined {
    const map: Record<LlmProvider, string> = {
      [LlmProvider.Anthropic]: 'ANTHROPIC_API_KEY',
      [LlmProvider.Gemini]: 'GEMINI_API_KEY',
      [LlmProvider.OpenAiCompatible]: 'OPENAI_API_KEY',
    };
    const value = this.env.get<string>(map[provider]);
    return value ? value : undefined;
  }

  /** Client-safe summary for the settings screen. */
  async view(): Promise<AiProviderConfigView> {
    const tenant = await this.configs.findOne({ where: {} as never });
    if (tenant) {
      const key = this.cipher.decrypt(tenant.apiKeyCipher);
      return {
        configured: true,
        provider: tenant.provider,
        model: tenant.model,
        baseUrl: tenant.baseUrl,
        keyHint: key.slice(-4),
        source: 'tenant',
      };
    }
    const global = this.resolveGlobal();
    return global
      ? {
          configured: true,
          provider: global.provider,
          model: global.model,
          baseUrl: global.baseUrl ?? null,
          source: 'global',
        }
      : { configured: false, source: 'none' };
  }

  /** Create or replace the org's provider config (Owner/Admin). */
  async upsert(dto: UpsertAiProviderConfigDto): Promise<AiProviderConfigView> {
    const existing = await this.configs.findOne({ where: {} as never });
    const payload = {
      ...(existing ? { id: existing.id } : {}),
      provider: dto.provider,
      apiKeyCipher: this.cipher.encrypt(dto.apiKey),
      model: dto.model ?? null,
      baseUrl: dto.baseUrl ?? null,
    };
    try {
      await this.configs.save(payload as never);
    } catch (err) {
      if (err instanceof QueryFailedError) {
        throw new ServiceUnavailableException('Could not save AI config');
      }
      throw err;
    }
    return this.view();
  }

  /** Remove the org's config (falls back to global afterwards). */
  async remove(): Promise<void> {
    const existing = await this.configs.findOne({ where: {} as never });
    if (existing) await this.configs.deleteById(existing.id);
  }
}
