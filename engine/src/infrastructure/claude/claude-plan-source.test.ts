import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { claudePlanSource, planOf } from './claude-plan-source.js';

const account = (organizationType: string, organizationRateLimitTier: string | null) => ({
  oauthAccount: { organizationType, organizationRateLimitTier, emailAddress: 'x@example.com' },
});

describe('planOf', () => {
  it('names the plan from the account profile', () => {
    expect(planOf(account('claude_max', 'default_claude_max_20x'))).toBe('ultra');
    expect(planOf(account('claude_ultra', null))).toBe('ultra');
    expect(planOf(account('claude_max', 'default_claude_max_5x'))).toBe('max');
    expect(planOf(account('claude_pro', null))).toBe('pro');
  });

  it('is null for anything it does not know', () => {
    expect(planOf(account('claude_team', null))).toBeNull();
    expect(planOf({})).toBeNull();
    expect(planOf(null)).toBeNull();
    expect(planOf({ oauthAccount: 'x' })).toBeNull();
  });
});

describe('claudePlanSource', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  });

  it('reads .claude.json in CLAUDE_CONFIG_DIR, and is null when it is missing or broken', async () => {
    dir = mkdtempSync(join(tmpdir(), 'plan-'));
    const source = claudePlanSource({ CLAUDE_CONFIG_DIR: dir, HOME: '/nowhere' });
    expect(await source.current()).toBeNull();

    writeFileSync(
      join(dir, '.claude.json'),
      JSON.stringify(account('claude_max', 'default_claude_max_20x')),
    );
    expect(await source.current()).toBe('ultra');

    writeFileSync(join(dir, '.claude.json'), '{ broken');
    expect(await source.current()).toBeNull();
  });
});
