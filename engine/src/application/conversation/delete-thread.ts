import { DomainError, isActive } from '../../domain/index.js';
import { NotFoundError } from '../errors.js';
import type { ArtifactStore } from '../ports/artifact-store.js';
import type { AttachmentStore } from '../ports/attachment-store.js';
import { transact, type TransactionDeps } from '../transaction.js';

/**
 * The owner deletes a whole chat for good: its messages, tasks, runs, sessions and journal. It refuses
 * while anything of the thread is still going, so a worker never loses its rows under its feet.
 * Branches, worktrees and pull requests are left alone.
 */
export class DeleteThread {
  constructor(
    private readonly deps: TransactionDeps & {
      readonly artifacts: ArtifactStore;
      readonly attachments: AttachmentStore;
    },
  ) {}

  async execute(threadId: string): Promise<void> {
    const taskIds = await transact(this.deps, async (tx, outbox) => {
      const thread = await tx.threads.get(threadId);
      if (thread === null) throw new NotFoundError('thread', threadId);

      const tasks = await tx.tasks.listByThread(threadId);
      const active = tasks.find(isActive);
      if (active !== undefined) {
        throw new DomainError(
          'thread_busy',
          `Thread has an active task ${active.id} (${active.stage}) — cancel it first`,
        );
      }
      const running = (await tx.runs.listRunning()).find((run) => run.threadId === threadId);
      if (running !== undefined) {
        throw new DomainError(
          'thread_busy',
          'A run of this thread is still running — stop it first',
        );
      }

      await tx.threads.deleteWithContents(threadId);
      outbox.info('thread deleted', { threadId, tasks: tasks.length });
      outbox.threadDeleted(threadId);
      return tasks.map((task) => task.id);
    });
    try {
      await this.deps.attachments.removeThread(threadId);
    } catch (error) {
      this.deps.notifiers.logger.warn('could not remove thread attachments', {
        threadId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    // The rows are gone for good; a leftover folder is only disk space, so a failure is not fatal.
    for (const taskId of taskIds) {
      try {
        await this.deps.artifacts.remove(taskId);
      } catch (error) {
        this.deps.notifiers.logger.warn('could not remove task artifacts', {
          taskId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}
