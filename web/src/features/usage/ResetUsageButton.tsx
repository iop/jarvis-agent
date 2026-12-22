import { useState } from 'react';
import { useCanMutate, useResetUsage } from '../../api/queries';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import styles from './Usage.module.css';

/** Starts "spent today" over from now (LIM-04); asks first because it cannot be undone. */
export function ResetUsageButton() {
  const [asking, setAsking] = useState(false);
  const reset = useResetUsage();
  const canMutate = useCanMutate();
  return (
    <>
      <button
        type="button"
        className={styles.reset}
        disabled={!canMutate || reset.isPending}
        onClick={() => setAsking(true)}
      >
        Reset
      </button>
      <ConfirmDialog
        open={asking}
        title="Reset today's usage?"
        description="Tokens used today start again from 0 and queued work starts at once. Midnight still resets it as before."
        confirmLabel="Reset usage"
        onConfirm={() => {
          setAsking(false);
          reset.mutate();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
