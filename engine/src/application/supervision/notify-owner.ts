import {
  elapsedMs,
  isActive,
  MS_PER_MINUTE,
  STAGE_CHANGED,
  type Task,
  type TaskEvent,
} from '../../domain/index.js';
import type { NoticeKind, OwnerNotifier } from '../ports/owner-notifier.js';
import type { Repositories } from '../ports/unit-of-work.js';
import { TaskWaiting } from '../queries/waiting.js';
import type { TaskDeps } from '../tasks/deps.js';
import { transact } from '../transaction.js';

/** An owner who is in the chat answers within this; no push then. */
export const NOTIFY_AFTER_MS = MS_PER_MINUTE;
/** A repository without CI never turns green; its PR is announced when no check has shown up by now. */
export const NO_CI_AFTER_MS = 10 * MS_PER_MINUTE;
export const REMIND_AFTER_MS = 60 * MS_PER_MINUTE;
/** Older waits are not news: switching notifications on must not announce every forgotten task. */
const NEWS_FOR_MS = 24 * 60 * MS_PER_MINUTE;
const RETRY_AFTER_MS = 5 * MS_PER_MINUTE;
const NOTIFIED = 'owner_notified';

interface Wait {
  /** Names this wait: the same key is announced once and reminded once. */
  readonly key: string;
  readonly kind: NoticeKind;
  readonly since: string;
  readonly after: number;
}

/**
 * Tells the owner, outside the web UI, that a task waits for them: once when the wait has lasted a minute,
 * once more after an hour. What was sent is in the journal, so a restart does not repeat it.
 */
export class NotifyOwner {
  private pausedUntil: string | null = null;

  constructor(
    private readonly deps: TaskDeps & {
      readonly waiting: TaskWaiting;
      /** Absent: notifications are off. */
      readonly notifier?: OwnerNotifier;
    },
  ) {}

  async execute(): Promise<void> {
    const { uow, clock, notifier, notifiers, writer } = this.deps;
    if (notifier === undefined) return;
    const now = clock.now();
    if (this.pausedUntil !== null && now < this.pausedUntil) return;
    const due = await uow.run(async (tx) => {
      const found: { task: Task; wait: Wait; reminder: boolean }[] = [];
      for (const task of await tx.tasks.listAll()) {
        if (task.held || !(isActive(task) || task.stage === 'Failed')) continue;
        if (task.stage === 'Failed' && elapsedMs(task.updatedAt, now) > NEWS_FOR_MS) continue;
        const journal = await tx.journal.list(task.id);
        const wait = await this.waitOf(tx, task, journal);
        if (wait === null) continue;
        const waited = elapsedMs(wait.since, now);
        if (waited < wait.after || waited > NEWS_FOR_MS) continue;
        const sent = journal.filter((e) => e.type === NOTIFIED && e.data['key'] === wait.key);
        const first = sent[0];
        if (first === undefined) found.push({ task, wait, reminder: false });
        else if (
          sent.length === 1 &&
          wait.kind !== 'review' &&
          wait.kind !== 'failed' &&
          elapsedMs(first.at, now) >= REMIND_AFTER_MS
        ) {
          found.push({ task, wait, reminder: true });
        }
      }
      return found;
    });
    for (const { task, wait, reminder } of due) {
      try {
        await notifier.notify({ taskId: task.id, kind: wait.kind, reminder });
      } catch (error) {
        // The same service would refuse the rest too; do not hold up the other supervisors.
        this.pausedUntil = new Date(Date.parse(now) + RETRY_AFTER_MS).toISOString();
        notifiers.logger.warn('owner notification failed', {
          taskId: task.id,
          error: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      await transact(this.deps, (tx) =>
        writer.note(tx, task.id, NOTIFIED, 'system', { key: wait.key, kind: wait.kind, reminder }),
      );
    }
  }

  private async waitOf(
    tx: Repositories,
    task: Task,
    journal: readonly TaskEvent[],
  ): Promise<Wait | null> {
    const entered = journal.findLast((e) => e.type === STAGE_CHANGED)?.at ?? task.updatedAt;
    if (task.stage === 'Failed') {
      return { key: `failed:${entered}`, kind: 'failed', since: entered, after: NOTIFY_AFTER_MS };
    }
    const watch = await tx.watches.get(task.id);
    const waitingFor = await this.deps.waiting.of(tx, task, watch);
    if (waitingFor === 'owner') {
      const card = (await tx.messages.openCards(task.id)).at(-1);
      if (card !== undefined) {
        const kind =
          card.kind === 'decision'
            ? 'approval'
            : card.kind === 'permission'
              ? 'permission'
              : 'question';
        return { key: card.id, kind, since: card.at, after: NOTIFY_AFTER_MS };
      }
      const run = (await tx.runs.listByTask(task.id)).at(-1);
      return {
        key: `stopped:${task.stage}:${run?.id ?? entered}`,
        kind: 'stopped',
        since: run?.finishedAt ?? entered,
        after: NOTIFY_AFTER_MS,
      };
    }
    if (task.stage !== 'PR Open' || task.pr === null) return null;
    const green = watch?.summary?.ciGreen === true;
    if (!green && (watch?.summary?.checks.length ?? 0) > 0) return null;
    return {
      key: `review:${watch?.summary?.headSha ?? task.pr.number}`,
      kind: 'review',
      since: entered,
      after: green ? NOTIFY_AFTER_MS : NO_CI_AFTER_MS,
    };
  }
}
