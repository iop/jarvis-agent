import { acceptsFollowUp } from '../../domain/index.js';
import { ForbiddenError, InvalidInputError } from '../errors.js';
import { attachmentsOf } from '../runs/owner-input.js';
import type { RunIdentity } from '../run-identity.js';
import type { TaskDeps } from '../tasks/deps.js';
import { loadTask, requireDispatcher } from '../tasks/guards.js';
import { transact } from '../transaction.js';

/** DSP-04: the dispatcher forwards the owner's words to a task's worker; they wait as queued input. */
export class SendToTask {
  constructor(private readonly deps: TaskDeps) {}

  async execute(
    identity: RunIdentity,
    input: {
      readonly taskId: string;
      readonly message: string;
      /** ATT-16: ids of files the owner sent in this same thread. */
      readonly attachments?: readonly string[];
    },
  ): Promise<void> {
    requireDispatcher(identity);
    return transact(this.deps, async (tx, outbox) => {
      const task = await loadTask(tx, input.taskId);
      if (!acceptsFollowUp(task)) {
        throw new ForbiddenError(`task ${task.id} is ${task.stage}; it takes no more input`);
      }
      const known = new Map(
        (await tx.messages.listByThread(task.threadId))
          .filter((m) => m.kind === 'owner')
          .flatMap((m) => attachmentsOf(m))
          .map((file) => [file.id, file] as const),
      );
      const files = (input.attachments ?? []).map((id) => {
        const file = known.get(id);
        if (file === undefined) {
          throw new InvalidInputError(`attachment ${id} is not a file of this thread`);
        }
        return file;
      });
      const message = await this.deps.messages.postOwner(tx, outbox, {
        threadId: task.threadId,
        taskId: task.id,
        text: input.message,
        attachments: files,
      });
      await this.deps.writer.note(tx, task.id, 'owner_input', 'agent', { messageId: message.id });
      outbox.deliverToWorker(task.id);
    });
  }
}
