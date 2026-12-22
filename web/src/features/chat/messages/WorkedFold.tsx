import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../../../components/Icon';
import { formatDuration } from '../../tasks/format';
import styles from './WorkedFold.module.css';

/** GR-9: `Worked for 41s ›`, a hairline, and the run's messages when it is opened. */
export function WorkedFold({ durationMs, children }: { durationMs: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.fold}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        Worked for {formatDuration(durationMs)}
        <Icon name="chevronRight" size="sm" className={open ? styles.open : undefined} />
      </button>
      <div id={id} className={styles.body} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
