import type { UsageDto } from '@jarvis/shared';
import { formatTokenCount } from '../features/tasks/format';
import { RelativeTime } from './RelativeTime';
import styles from './UsageMeter.module.css';

const WARNING_RATIO = 0.8;

type UsageLevel = 'ok' | 'warning' | 'paused';

export function usageLevel(usage: UsageDto): UsageLevel {
  if (usage.paused || usage.todayTokens >= usage.budgetTokens) return 'paused';
  return usage.todayTokens / usage.budgetTokens >= WARNING_RATIO ? 'warning' : 'ok';
}

export function UsageMeter({ usage }: { usage: UsageDto }) {
  const level = usageLevel(usage);
  const percent = Math.min(100, Math.round((usage.todayTokens / usage.budgetTokens) * 100));
  const label = `${formatTokenCount(usage.todayTokens)} / ${formatTokenCount(usage.budgetTokens)} tokens today`;
  const bar = (
    <span
      role="progressbar"
      aria-label="Daily budget used"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={styles.track}
    >
      <span className={`${styles.fill} ${styles[level]}`} style={{ width: `${percent}%` }} />
    </span>
  );
  const state =
    level === 'paused' ? 'Paused' : level === 'warning' ? `Near limit (${percent}%)` : null;

  return (
    <div className={styles.meter}>
      <p className={styles.headline}>{label}</p>
      {bar}
      <p className={styles.detail}>
        {state ? <strong className={styles[level]}>{state}. </strong> : null}
        Resets <RelativeTime at={usage.resetsAt} />
      </p>
    </div>
  );
}
