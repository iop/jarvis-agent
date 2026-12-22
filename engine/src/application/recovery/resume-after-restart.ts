import type { TaskStage } from '@jarvis/shared';
import { interruptRun } from '../../domain/index.js';
import type { BodyOf } from '../conversation/message-bodies.js';
import type { LiveRuns } from '../runs/live-runs.js';
import type { ExpireOrphanedPermissions } from '../supervision/expire-orphaned-permissions.js';
import type { TaskDeps } from '../tasks/deps.js';
import { transact } from '../transaction.js';

/** Stages in which a worker should be running. The others wait for the owner, the PR or nothing. */
const WORKER_STAGES: readonly TaskStage[] = [
  'Intake',
  'Context',
  'Implementing',
  'Verifying',
  'Reviewing',
  'Fixing',
];

const RESTARTED = 'worker_restarted';
const LEFT_IDLE = 'worker_left_idle';
/**
 * What gives a worker something new to do after its last run ended. `auto_continued` is the next run the
 * scheduler had queued: the queue is in memory, so a restart before a slot was free would lose it.
 */
const NEW_WORK: readonly string[] = [
  'stage_changed',
  'owner_input',
  'worker_input',
  'auto_continued',
];

/**
 * ST-04, ST-05, NFR-04: run once when the engine starts. Runs the database still calls `running`
 * lost their process, so they become `interrupted`; permission requests nobody can answer are
 * denied; every task that was being worked on gets a worker again (its stored session is resumed),
 * except one whose worker had already ended its turn with nothing new to do;
 * threads with unprocessed owner messages get their dispatcher turn.
 *
 * Calling it again changes nothing and says nothing twice: only runs without a live process are
 * touched, and the "restarted" line is posted once per interruption.
 */
export class ResumeAfterRestart {
  constructor(
    private readonly deps: TaskDeps & {
      readonly liveRuns: LiveRuns;
      readonly orphanedPermissions: ExpireOrphanedPermissions;
    },
  ) {}

  async execute(): Promise<void> {
    await this.interruptLostRuns();
    await this.deps.orphanedPermissions.execute();
    await this.resumeWork();
  }

  private async interruptLostRuns(): Promise<void> {
    const { uow, clock, writer, liveRuns, notifiers } = this.deps;
    const interrupted = await uow.run(async (tx) => {
      const lost = (await tx.runs.listRunning()).filter((r) => liveRuns.get(r.id) === undefined);
      for (const run of lost) {
        await tx.runs.save(interruptRun(run, clock.now()));
        if (run.taskId !== null) {
          await writer.note(tx, run.taskId, 'run_interrupted', 'system', { runId: run.id });
        }
      }
      return lost;
    });
    for (const run of interrupted) {
      await notifiers.events.publish({ type: 'run', id: run.id });
      if (run.taskId !== null) await notifiers.events.publish({ type: 'task', id: run.taskId });
    }
    if (interrupted.length > 0) await notifiers.events.publish({ type: 'overview' });
  }

  private resumeWork(): Promise<void> {
    return transact(this.deps, async (tx, outbox) => {
      for (const task of await tx.tasks.listActive()) {
        if (!WORKER_STAGES.includes(task.stage)) continue;
        const journal = await tx.journal.list(task.id);
        // A worker that ended its turn on its own and got nothing new since was not cut off by this
        // restart. Waking it only rewrites its whole context to hear "nothing to do": one such task
        // cost about $2.90 on every deploy, seventeen times.
        const lastRun = (await tx.runs.listByTask(task.id))
          .filter((r) => r.role === 'worker')
          .at(-1);
        const endedAt = lastRun?.status === 'completed' ? lastRun.finishedAt : null;
        if (
          endedAt != null &&
          !journal.some((e) => NEW_WORK.includes(e.type) && e.at > endedAt) &&
          (await tx.messages.queuedWorkerInput(task.id)).length === 0
        ) {
          if (!journal.some((e) => e.type === LEFT_IDLE && e.at > endedAt)) {
            await this.deps.writer.note(tx, task.id, LEFT_IDLE, 'system', { stage: task.stage });
            const body: BodyOf<'system'> = {
              text: `The worker of ${task.id} had stopped in ${task.stage} before the restart and was not started again. Retry the stage or write to it to continue.`,
            };
            await this.deps.messages.post(tx, outbox, {
              threadId: task.threadId,
              taskId: task.id,
              kind: 'system',
              body,
            });
          }
          continue;
        }
        if (journal.at(-1)?.type !== RESTARTED) {
          await this.deps.writer.note(tx, task.id, RESTARTED, 'system', { stage: task.stage });
          const body: BodyOf<'system'> = { text: `Worker restarted from stage ${task.stage}` };
          await this.deps.messages.post(tx, outbox, {
            threadId: task.threadId,
            taskId: task.id,
            kind: 'system',
            body,
          });
        }
        outbox.requestWorkerRun(task.id, 'resume');
      }
      for (const threadId of await tx.messages.threadsWithQueuedDispatcherInput()) {
        if ((await tx.tasks.activeForThread(threadId)) === null) {
          outbox.requestDispatcherTurn(threadId);
        }
      }
    });
  }
}
