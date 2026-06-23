import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiBudget } from './entities/ai-budget.entity';
import { MeteringService } from './metering.service';

/** A tenant's budget status for the current period. */
export interface BudgetView {
  limit: number | null;
  used: number;
  remaining: number | null;
}

/**
 * Per-tenant AI budget enforcement (M8, FR-PLAT-3). Before an AI call, the
 * chokepoint asks {@link assertWithinBudget}; if the org has a limit and has hit
 * it for the period, the call is throttled with a clear 429 rather than running
 * up cost. Owners/Admins set the limit; null means unlimited.
 */
@Injectable()
export class AiBudgetService {
  constructor(
    @InjectRepository(AiBudget)
    private readonly budgets: Repository<AiBudget>,
    private readonly metering: MeteringService,
  ) {}

  /** The org's token limit, or null if unlimited / unset. */
  async getLimit(orgId: string): Promise<number | null> {
    const row = await this.budgets.findOne({ where: { orgId } });
    return row?.monthlyTokenLimit != null ? Number(row.monthlyTokenLimit) : null;
  }

  /** Throttle the AI call if the period budget is spent (FR-PLAT-3). */
  async assertWithinBudget(orgId: string): Promise<void> {
    const limit = await this.getLimit(orgId);
    if (limit === null) return;
    const used = await this.metering.currentTokens(orgId);
    if (used >= limit) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'ai_budget_exceeded',
          message: `AI budget reached: used ${used} of ${limit} tokens this period (${this.metering.period()}). Raise the budget or wait for the next period.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Set or clear (null) the org's monthly token budget (Owner/Admin). */
  async setLimit(orgId: string, limit: number | null): Promise<BudgetView> {
    const existing = await this.budgets.findOne({ where: { orgId } });
    if (existing) {
      existing.monthlyTokenLimit = limit === null ? null : String(limit);
      await this.budgets.save(existing);
    } else {
      await this.budgets.save(
        this.budgets.create({
          orgId,
          monthlyTokenLimit: limit === null ? null : String(limit),
        }),
      );
    }
    return this.view(orgId);
  }

  async view(orgId: string): Promise<BudgetView> {
    const limit = await this.getLimit(orgId);
    const used = await this.metering.currentTokens(orgId);
    return {
      limit,
      used,
      remaining: limit === null ? null : Math.max(0, limit - used),
    };
  }
}
