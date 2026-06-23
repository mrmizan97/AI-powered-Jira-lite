import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../../core/redis/redis.service';
import { UsageCounter } from './entities/usage-counter.entity';

const AI_TOKENS = 'ai_tokens';
/** Active-user sets live a little over a month so the period's set survives it. */
const ACTIVE_TTL_SECONDS = 40 * 24 * 3600;

/** Current-period usage snapshot for a tenant. */
export interface UsageSnapshot {
  period: string;
  aiTokens: number;
  activeUsers: number;
}

/**
 * Per-tenant usage metering (M8, FR-PLAT-2). AI token spend is a running counter
 * in Postgres (atomic upsert, so concurrent AI calls can't lose increments);
 * active users are a per-period Redis set (cheap distinct count). All reads and
 * writes take an explicit orgId, so this is a plain singleton.
 */
@Injectable()
export class MeteringService {
  constructor(
    @InjectRepository(UsageCounter)
    private readonly counters: Repository<UsageCounter>,
    private readonly redis: RedisService,
  ) {}

  /** Billing period for "now", `YYYY-MM`. */
  period(date: Date = new Date()): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  /** Add to this period's AI-token total (atomic upsert). */
  async recordTokens(orgId: string, tokens: number): Promise<void> {
    if (tokens <= 0) return;
    await this.counters.query(
      `INSERT INTO usage_counters (org_id, period, metric, value)
         VALUES ($1, $2, $3, $4)
       ON CONFLICT (org_id, period, metric)
         DO UPDATE SET value = usage_counters.value + EXCLUDED.value,
                       updated_at = now()`,
      [orgId, this.period(), AI_TOKENS, tokens],
    );
  }

  /** This period's AI-token total. */
  async currentTokens(orgId: string): Promise<number> {
    const row = await this.counters.findOne({
      where: { orgId, period: this.period(), metric: AI_TOKENS },
    });
    return row ? Number(row.value) : 0;
  }

  /** Mark a user active this period (distinct, deduped in a Redis set). */
  async recordActiveUser(orgId: string, userId: string): Promise<void> {
    const key = this.activeKey(orgId);
    const client = this.redis.raw;
    await client.sadd(key, userId);
    await client.expire(key, ACTIVE_TTL_SECONDS);
  }

  async usage(orgId: string): Promise<UsageSnapshot> {
    const [aiTokens, activeUsers] = await Promise.all([
      this.currentTokens(orgId),
      this.redis.raw.scard(this.activeKey(orgId)),
    ]);
    return { period: this.period(), aiTokens, activeUsers };
  }

  private activeKey(orgId: string): string {
    return `metering:active:${orgId}:${this.period()}`;
  }
}
