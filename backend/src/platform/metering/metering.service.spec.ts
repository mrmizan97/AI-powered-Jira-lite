import { MeteringService } from './metering.service';

describe('MeteringService.period', () => {
  const svc = new MeteringService(undefined as never, undefined as never);

  it('formats the billing period as YYYY-MM (UTC)', () => {
    expect(svc.period(new Date(Date.UTC(2026, 5, 3)))).toBe('2026-06');
    expect(svc.period(new Date(Date.UTC(2026, 0, 31)))).toBe('2026-01');
    expect(svc.period(new Date(Date.UTC(2025, 11, 1)))).toBe('2025-12');
  });
});
