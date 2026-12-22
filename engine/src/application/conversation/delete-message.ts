import { DomainError, isAnswered, isCard } from '../../domain/index.js';
import { NotFoundError } from '../errors.js';
import type { AttachmentStore } from '../ports/attachment-store.js';
import { transact, type TransactionDeps } from '../transaction.js';

/**
 * The owner removes one message from a thread's feed. Any kind goes, except a card that still waits
 * for an answer: dropping it would strand the permission request, question or decision behind it.
 * A queued owner message is deleted with its row, so no run ever picks it up.
 */
export class DeleteMessage {
  constructor(private readonly deps: TransactionDeps & { readonly attachments: AttachmentStore }) {}

  async execute(input: { readonly threadId: string; readonly messageId: string }): Promise<void> {
    const files = await transact(this.deps, async (tx, outbox) => {
      const message = await tx.messages.get(input.messageId);
      if (message === null || message.threadId !== input.threadId) {
        throw new NotFoundError('message', input.messageId);
      }
      if (isCard(message) && !isAnswered(message)) {
        throw new DomainError('card_open', 'Answer or dismiss this card first');
      }
      await tx.messages.delete(message.id);
      outbox.threadChanged(message.threadId);
      const attached = (message.body as { attachments?: readonly { id: string }[] }).attachments;
      return (attached ?? []).map((file) => file.id);
    });
    // ATT-12: a failed removal is logged; the sweep tries again when the task ends.
    if (files.length > 0) {
      try {
        await this.deps.attachments.removeFiles(input.threadId, files);
      } catch (error) {
        this.deps.notifiers.logger.warn('could not remove message attachments', {
          threadId: input.threadId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}
