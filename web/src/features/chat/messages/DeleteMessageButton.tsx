import { useState } from 'react';
import type { MessageDto } from '@jarvis/shared';
import { useCanMutate, useDeleteMessage } from '../../../api/queries';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon } from '../../../components/Icon';
import styles from './DeleteMessageButton.module.css';

/** A card that still waits for the owner's answer cannot be deleted (the engine answers 409). */
function isOpenCard(message: MessageDto): boolean {
  return (
    (message.kind === 'decision' || message.kind === 'question' || message.kind === 'permission') &&
    message.answeredAt === null
  );
}

/**
 * THR-DEL-02: a small trash button for one message, shown on hover and focus (always, faintly, on
 * touch), that asks before it removes the message for good.
 */
export function DeleteMessageButton({
  message,
  className,
}: {
  message: MessageDto;
  /** Where the host places and reveals the button. */
  className?: string;
}) {
  const canMutate = useCanMutate();
  const remove = useDeleteMessage();
  const [confirming, setConfirming] = useState(false);
  if (!canMutate || isOpenCard(message)) return null;
  return (
    <>
      <button
        type="button"
        data-delete-message
        className={[styles.button, className].filter(Boolean).join(' ')}
        aria-label="Delete message"
        title="Delete message"
        onClick={() => {
          remove.reset();
          setConfirming(true);
        }}
      >
        <Icon name="trash" size="sm" />
      </button>
      <ConfirmDialog
        open={confirming}
        title="Delete this message?"
        description="It is removed permanently."
        confirmLabel="Delete"
        destructive
        error={remove.error?.message}
        onConfirm={() =>
          remove.mutate(
            { threadId: message.threadId, messageId: message.id },
            { onSuccess: () => setConfirming(false) },
          )
        }
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}
