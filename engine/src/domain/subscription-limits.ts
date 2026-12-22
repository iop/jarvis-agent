import type { IsoTime } from './time.js';

/** One window of the Claude subscription as the CLI reports it. */
export interface SubscriptionWindow {
  /** 0..1 of the allowance used. */
  readonly utilization: number;
  readonly resetsAt: IsoTime;
  readonly status: string;
}

/** What the CLI last said about the subscription's 5-hour and weekly limits. */
export interface SubscriptionLimits {
  readonly fiveHour: SubscriptionWindow | null;
  readonly sevenDay: SubscriptionWindow | null;
  readonly observedAt: IsoTime;
}

/** A line that reports one window must not erase the other: keep the earlier window where `next` has none. */
export function mergeSubscriptionLimits(
  previous: SubscriptionLimits | null,
  next: SubscriptionLimits,
): SubscriptionLimits {
  return {
    fiveHour: next.fiveHour ?? previous?.fiveHour ?? null,
    sevenDay: next.sevenDay ?? previous?.sevenDay ?? null,
    observedAt: next.observedAt,
  };
}
