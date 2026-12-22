import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SubscriptionPlan } from '@jarvis/shared';
import type { SubscriptionPlanSource } from '../../application/ports/subscription-plan-source.js';
import type { EnvSource } from '../config/index.js';

const text = (value: unknown): string => (typeof value === 'string' ? value.toLowerCase() : '');

/**
 * The plan from the account profile the CLI keeps in `.claude.json`. Only the two plan fields are read.
 * Values seen on a live account: `claude_max` + `default_claude_max_20x` (Ultra, formerly Max 20x).
 * `claude_pro` is not confirmed on a live account; anything unknown is null.
 */
export function planOf(config: unknown): SubscriptionPlan | null {
  if (typeof config !== 'object' || config === null) return null;
  const account = (config as Record<string, unknown>)['oauthAccount'];
  if (typeof account !== 'object' || account === null) return null;
  const type = text((account as Record<string, unknown>)['organizationType']);
  const tier = text((account as Record<string, unknown>)['organizationRateLimitTier']);
  if (tier.includes('20x') || tier.includes('ultra') || type.includes('ultra')) return 'ultra';
  if (type === 'claude_max') return 'max';
  if (type === 'claude_pro') return 'pro';
  return null;
}

/**
 * Reads the plan on every call, not `claude auth status`: that one keeps the plan from login time,
 * while the CLI refreshes this profile itself.
 * shortcut: re-reads the file per overview request; cache it by mtime if the overview gets hot.
 */
export function claudePlanSource(env: EnvSource): SubscriptionPlanSource {
  const dir = env['CLAUDE_CONFIG_DIR'] || env['HOME'] || homedir();
  const path = join(dir, '.claude.json');
  return {
    current: async () => {
      try {
        return planOf(JSON.parse(await readFile(path, 'utf8')));
      } catch {
        return null;
      }
    },
  };
}
