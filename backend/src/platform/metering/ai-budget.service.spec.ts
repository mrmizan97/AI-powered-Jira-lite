import { AiBudgetService } from './ai-budget.service';
import { MeteringService } from './metering.service';

describe('AiBudgetService', () => {
  const make = (limitRow: { monthlyTokenLimit: string | null } | null, used: number) => {
    const budgets = {
      findOne: jest.fn().mockResolvedValue(limitRow),
      save: jest.fn(),
      create: jest.fn((x) => x),
    };
    const metering = {
      currentTokens: jest.fn().mockResolvedValue(used),
      period: jest.fn().mockReturnValue('2026-06'),
    } as unknown as MeteringService;
    return { service: new AiBudgetService(budgets as never, metering), budgets };
  };

  it('allows the call when no budget is set (unlimited)', async () => {
    const { service } = make(null, 999999);
    await expect(service.assertWithinBudget('org-1')).resolves.toBeUndefined();
  });

  it('allows the call when under budget', async () => {
    const { service } = make({ monthlyTokenLimit: '1000' }, 500);
    await expect(service.assertWithinBudget('org-1')).resolves.toBeUndefined();
  });

  it('throttles with a 429 when the budget is reached', async () => {
    const { service } = make({ monthlyTokenLimit: '1000' }, 1000);
    await expect(service.assertWithinBudget('org-1')).rejects.toMatchObject({
      status: 429,
    });
  });

  it('reports remaining budget', async () => {
    const { service } = make({ monthlyTokenLimit: '1000' }, 300);
    expect(await service.view('org-1')).toEqual({
      limit: 1000,
      used: 300,
      remaining: 700,
    });
  });
});
