import {
  elapsedMs,
  STAGE_CHANGED,
  toMs,
  type IsoTime,
  type Run,
  type TaskEvent,
} from '../../domain/index.js';

/** When the owner last retried the task (a fresh time budget starts there), or null. */
function lastRetryAt(journal: readonly TaskEvent[]): IsoTime | null {
  const retries = journal.filter((e) => e.type === STAGE_CHANGED && e.data.cause === 'owner_retry');
  return retries.at(-1)?.at ?? null;
}

/**
 * A permission card keeps its run alive while the owner is asked (up to `limits.permissionTimeoutMinutes`),
 * so that wait would count as work: four unanswered cards overnight once failed a task at its time limit.
 * This is the time between each `permission_requested` and its answer or timeout, an open one up to `now`.
 */
function permissionWaitMs(
  journal: readonly TaskEvent[],
  since: IsoTime | null,
  now: IsoTime,
): number {
  const closedAt = new Map<unknown, IsoTime>();
  for (const e of journal) {
    if (e.type === 'permission_answered' || e.type === 'permission_timeout') {
      closedAt.set(e.data['permissionId'], e.at);
    }
  }
  return journal
    .filter(
      (e) => e.type === 'permission_requested' && (since === null || toMs(e.at) >= toMs(since)),
    )
    .reduce((sum, e) => sum + elapsedMs(e.at, closedAt.get(e.data['permissionId']) ?? now), 0);
}

/**
 * WRK-11: active worker time is the sum of the durations of the task's worker runs since the last
 * owner retry; a run that is still going counts up to `now`. Waiting for a slot or for an answer to a
 * question is not counted because no run exists then; waiting on a permission card is taken out.
 */
export function activeWorkerMs(
  runs: readonly Run[],
  journal: readonly TaskEvent[],
  now: IsoTime,
): number {
  const since = lastRetryAt(journal);
  const ran = runs
    .filter((r) => r.role === 'worker' && (since === null || toMs(r.startedAt) >= toMs(since)))
    .reduce((sum, r) => sum + elapsedMs(r.startedAt, r.finishedAt ?? now), 0);
  return Math.max(0, ran - permissionWaitMs(journal, since, now));
}
