import type { SubscriptionPlan } from '@jarvis/shared';

/** Which Claude plan the owner's login is on; null when it cannot be told. */
export interface SubscriptionPlanSource {
  current(): Promise<SubscriptionPlan | null>;
}
