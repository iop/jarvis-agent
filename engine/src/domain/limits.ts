import type { JarvisConfig } from '@jarvis/shared';
import { elapsedMs, MS_PER_MINUTE, type IsoTime } from './time.js';

export type Limits = JarvisConfig['limits'];

/**
 * How much one cache-read token counts toward `limits.dailyBudgetTokens`. A cache read costs a tenth
 * of a fresh input token, and a long task reads its cached context on every turn: at full weight one
 * ~$20 task used half of the day's tokens. Every other kind counts in full.
 */
export const CACHE_READ_BUDGET_WEIGHT = 0.1;

/** The tokens a run's usage counts toward the daily budget. */
export function budgetTokens(usage: {
  readonly input: number;
  readonly output: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
}): number {
  return usage.input + usage.output + usage.cacheWrite + usage.cacheRead * CACHE_READ_BUDGET_WEIGHT;
}

/** Remaining daily budget in tokens, never negative. */
export function usageLeft(
  spentTodayTokens: number,
  limits: Pick<Limits, 'dailyBudgetTokens'>,
): number {
  return Math.max(0, limits.dailyBudgetTokens - spentTodayTokens);
}

export type StartDecision =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'daily_budget_reached' };

/** LIM-04: once the day's tokens reach the budget no new run starts. */
export function canStartRun(
  spentTodayTokens: number,
  limits: Pick<Limits, 'dailyBudgetTokens'>,
): StartDecision {
  return usageLeft(spentTodayTokens, limits) > 0
    ? { ok: true }
    : { ok: false, reason: 'daily_budget_reached' };
}

/** WRK-11: active worker time (sum of worker run durations since the last owner retry) at or over the limit. */
export function isTaskTimedOut(
  activeMs: number,
  limits: Pick<Limits, 'taskTimeoutMinutes'>,
): boolean {
  return activeMs >= limits.taskTimeoutMinutes * MS_PER_MINUTE;
}

/** DSP-09: a run that produced no event for `stallMinutes` is stalled. */
export function isStalled(
  lastEventAt: IsoTime,
  now: IsoTime,
  limits: Pick<Limits, 'stallMinutes'>,
): boolean {
  return elapsedMs(lastEventAt, now) >= limits.stallMinutes * MS_PER_MINUTE;
}
