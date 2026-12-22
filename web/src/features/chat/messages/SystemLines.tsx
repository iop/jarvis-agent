import { useId, useState } from 'react';
import type { MessageDto } from '@jarvis/shared';
import { Icon } from '../../../components/Icon';
import { DeleteMessageButton } from './DeleteMessageButton';
import { formatMessageTime } from './messageTime';
import { collapseRepeats, isErrorLine, systemLineText } from './groupSystem';
import styles from './SystemLines.module.css';

/** One quiet line; the time shows on hover and focus and is always in the accessible tree. */
export function SystemLine({ message, count = 1 }: { message: MessageDto; count?: number }) {
  const time = formatMessageTime(message.createdAt);
  const failed = isErrorLine(message);
  return (
    <article
      className={failed ? `${styles.line} ${styles.error}` : styles.line}
      aria-label="System"
    >
      {failed ? <Icon name="error" size="sm" label="Error" className={styles.errorIcon} /> : null}
      <span className={styles.text}>{systemLineText(message)}</span>
      {count > 1 ? (
        <span className={styles.count} aria-label={`repeated ${count} times`}>
          ×{count}
        </span>
      ) : null}
      <time className={styles.time} dateTime={message.createdAt} title={time.full}>
        {time.short}
      </time>
      <DeleteMessageButton message={message} className={styles.delete} />
    </article>
  );
}

/**
 * GR-22: consecutive system lines as one quiet line, `N system updates ›`, that opens to the lines in
 * feed order. A lone line is shown as it is.
 */
export function SystemLines({ messages }: { messages: MessageDto[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const runs = collapseRepeats(messages);
  const [only] = runs;
  const errors = runs.filter((run) => isErrorLine(run.message)).length;
  if (!only) return null;
  if (runs.length === 1) {
    return (
      <div className={styles.group} role="group" aria-label="System messages">
        <SystemLine message={only.message} count={only.count} />
      </div>
    );
  }
  return (
    <div className={styles.group} role="group" aria-label="System messages">
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="refresh" size="sm" />
        {runs.length} system updates
        {errors > 0 ? (
          <span className={styles.errorCount}>
            <Icon name="error" size="sm" />
            {errors} {errors === 1 ? 'error' : 'errors'}
          </span>
        ) : null}
        <Icon name="chevronRight" size="sm" className={open ? styles.open : undefined} />
      </button>
      <div id={id} className={styles.earlier} hidden={!open}>
        {runs.map((run) => (
          <SystemLine key={run.message.id} message={run.message} count={run.count} />
        ))}
      </div>
    </div>
  );
}
