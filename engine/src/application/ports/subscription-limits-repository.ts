import type { SubscriptionLimits } from '../../domain/index.js';

/** The latest subscription limits seen on a run line; one value that is overwritten. */
export interface SubscriptionLimitsRepository {
  /** Overwrites the stored value. */
  save(next: SubscriptionLimits): Promise<void>;
  get(): Promise<SubscriptionLimits | null>;
}
