import type { AttachmentDto } from '@jarvis/shared';
import { isActive, isTerminal } from '../../domain/index.js';
import { InvalidInputError, NotFoundError } from '../errors.js';
import type { AttachmentFile, AttachmentStore } from '../ports/attachment-store.js';
import type { ConfigProvider } from '../ports/config-provider.js';
import { transact, type TransactionDeps } from '../transaction.js';

/** ATT-08, ATT-03: one upload becomes a `pending` file. The route has already bounded the body. */
export class UploadAttachment {
  constructor(
    private readonly deps: {
      readonly attachments: AttachmentStore;
      readonly config: ConfigProvider;
    },
  ) {}

  /** ATT-03: refuse by the announced size before the body is read. */
  assertSize(sizeBytes: number): void {
    const { maxFileMb } = this.deps.config.current().attachments;
    if (sizeBytes > maxFileMb * 1024 * 1024) {
      throw new InvalidInputError(`The file is over ${maxFileMb} MB`);
    }
  }

  execute(input: {
    readonly bytes: Uint8Array;
    readonly declaredType: string | null;
    readonly name: string;
  }): Promise<AttachmentDto> {
    if (input.bytes.length === 0) throw new InvalidInputError('The file is empty');
    this.assertSize(input.bytes.length);
    return this.deps.attachments.stage(input);
  }
}

/** ATT-13: a file is served only for the thread that owns it. */
export class OpenAttachment {
  constructor(private readonly deps: TransactionDeps & { readonly attachments: AttachmentStore }) {}

  async execute(threadId: string, attachmentId: string): Promise<AttachmentFile> {
    const known = await transact(
      this.deps,
      async (tx) => (await tx.threads.get(threadId)) !== null,
    );
    const file = known ? await this.deps.attachments.open(threadId, attachmentId) : null;
    if (file === null) throw new NotFoundError('attachment', attachmentId);
    return file;
  }
}

const PENDING_MAX_AGE_MS = 24 * 3600_000;

/**
 * ATT-11, ATT-21…ATT-23. A claimed file is deleted when a task of its thread has ended after the file's
 * message was sent, or when its thread is archived with nothing going on, and never while a run of the
 * thread is running. One pass is safe to repeat, which is also how a failed removal is retried.
 */
export class SweepAttachments {
  constructor(private readonly deps: TransactionDeps & { readonly attachments: AttachmentStore }) {}

  async execute(): Promise<{ readonly removed: number }> {
    const { attachments } = this.deps;
    await attachments.sweepPending(PENDING_MAX_AGE_MS);
    let removed = 0;
    for (const threadId of await attachments.threadIds()) {
      try {
        removed += await this.sweepThread(threadId);
      } catch (error) {
        this.deps.notifiers.logger.warn('attachment sweep failed for a thread', {
          threadId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { removed };
  }

  private async sweepThread(threadId: string): Promise<number> {
    const { attachments } = this.deps;
    const plan = await transact(this.deps, async (tx) => {
      const thread = await tx.threads.get(threadId);
      if (thread === null) return { all: true, ids: [] as string[] };
      const tasks = await tx.tasks.listByThread(threadId);
      const busy =
        tasks.some(isActive) ||
        (await tx.runs.listRunning()).some((run) => run.threadId === threadId);
      if (busy) return null;
      if (thread.archivedAt !== null) return { all: true, ids: [] as string[] };
      const endedAt = tasks
        .filter((task) => isTerminal(task.stage))
        .map((task) => task.updatedAt)
        .sort()
        .at(-1);
      if (endedAt === undefined) return null;
      const sentBefore = new Set<string>();
      for (const message of await tx.messages.listByThread(threadId)) {
        if (message.kind !== 'owner' || message.at > endedAt) continue;
        const files = (message.body as { attachments?: readonly { id: string }[] }).attachments;
        for (const file of files ?? []) sentBefore.add(file.id);
      }
      return { all: false, ids: [...sentBefore] };
    });
    if (plan === null) return 0;
    if (plan.all) {
      const count = (await attachments.listThread(threadId)).length;
      await attachments.removeThread(threadId);
      return count;
    }
    const present = new Set(await attachments.listThread(threadId));
    const doomed = plan.ids.filter((id) => present.has(id));
    await attachments.removeFiles(threadId, doomed);
    return doomed.length;
  }
}
