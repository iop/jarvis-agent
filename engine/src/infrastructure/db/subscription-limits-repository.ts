import type { SubscriptionLimitsRepository } from '../../application/ports/subscription-limits-repository.js';
import type { SubscriptionLimits } from '../../domain/index.js';
import type { Executor } from './client.js';
import { subscriptionLimits } from './schema.js';
import { toDate, toIso } from './time.js';

export class PgSubscriptionLimitsRepository implements SubscriptionLimitsRepository {
  constructor(private readonly db: Executor) {}

  async save(next: SubscriptionLimits): Promise<void> {
    const values = {
      fiveHour: next.fiveHour,
      sevenDay: next.sevenDay,
      observedAt: toDate(next.observedAt),
    };
    await this.db
      .insert(subscriptionLimits)
      .values({ id: 1, ...values })
      .onConflictDoUpdate({ target: subscriptionLimits.id, set: values });
  }

  async get(): Promise<SubscriptionLimits | null> {
    const [row] = await this.db.select().from(subscriptionLimits).limit(1);
    return row === undefined
      ? null
      : { fiveHour: row.fiveHour, sevenDay: row.sevenDay, observedAt: toIso(row.observedAt) };
  }
}
