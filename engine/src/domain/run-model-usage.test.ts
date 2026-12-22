import { describe, expect, it } from 'vitest';
import { ownModelUsage } from './run.js';

const entry = (cacheRead: number, costUsd: number, output = 0) => ({
  input: 0,
  output,
  cacheRead,
  cacheWrite: 0,
  costUsd,
});

describe('ownModelUsage', () => {
  it('keeps the whole figure for the first run of a session', () => {
    expect(ownModelUsage({ opus: entry(100, 1) }, [])).toEqual({ opus: entry(100, 1) });
  });

  it('subtracts what earlier runs of the session recorded, per model', () => {
    const own = ownModelUsage({ opus: entry(300, 3, 9), sonnet: entry(50, 0.5) }, [
      { opus: entry(100, 1, 4) },
      { opus: entry(150, 1.5, 2), sonnet: entry(50, 0.5) },
    ]);
    expect(own).toEqual({ opus: entry(50, 0.5, 3) });
  });

  it('never goes below zero', () => {
    expect(ownModelUsage({ opus: entry(10, 1, 5) }, [{ opus: entry(20, 2) }])).toEqual({
      opus: entry(0, 0, 5),
    });
  });
});
