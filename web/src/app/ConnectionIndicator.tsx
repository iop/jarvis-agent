import { useLiveStream, type ConnectionStatus } from '../api/stream';
import styles from './ConnectionIndicator.module.css';

const LABELS: Record<ConnectionStatus, { symbol: string; text: string }> = {
  live: { symbol: '●', text: 'Live' },
  reconnecting: { symbol: '◌', text: 'Reconnecting…' },
  offline: { symbol: '○', text: 'Offline' },
};

/** The engine connection state: a symbol and a word. `compact` keeps the word for assistive tech only. */
export function ConnectionIndicator({ compact = false }: { compact?: boolean }) {
  const { status } = useLiveStream();
  const { symbol, text } = LABELS[status];
  return (
    <span
      className={`${styles.indicator} ${styles[status]}`}
      role="status"
      aria-label="Engine connection"
      title={`Engine: ${text}`}
    >
      <span aria-hidden="true" className={styles.dot}>
        {symbol}
      </span>
      <span className={compact ? 'visually-hidden' : undefined}>{text}</span>
    </span>
  );
}
