import { UsageDtoSchema } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { usageOf } from './usage.js';

describe('usageOf', () => {
  it('reports whole tokens when cache reads make the weighted sum fractional', () => {
    const usage = usageOf(
      4_249_430.4,
      { dailyBudgetTokens: 100_000_000 },
      '2026-12-03T09:00:00.000Z',
    );

    expect(usage.todayTokens).toBe(4_249_430);
    expect(UsageDtoSchema.safeParse(usage).success).toBe(true);
  });
});
