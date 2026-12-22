import type {
  SubscriptionDto,
  SubscriptionPlan,
  SubscriptionWindowDto,
  UsageDto,
} from '@jarvis/shared';
import { Link } from 'react-router';
import { formatTokenCount } from '../features/tasks/format';
import styles from './SubscriptionMeter.module.css';

const WARNING = 0.8;
const timeFormat = new Intl.DateTimeFormat('en', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dayFormat = new Intl.DateTimeFormat('en', { weekday: 'short' });

type Level = 'ok' | 'warning' | 'full';
type WindowKey = 'fiveHour' | 'sevenDay';

const PLAN_NAMES: Record<SubscriptionPlan, string> = { pro: 'Pro', max: 'Max', ultra: 'Ultra' };
/**
 * Which windows each plan has, from Anthropic's help center (support.claude.com articles 8325606,
 * 11049741, 17728952): Pro and Max have a five-hour and a weekly limit; verified Ultra only a weekly one.
 */
const PLAN_WINDOWS: Record<SubscriptionPlan, readonly WindowKey[]> = {
  pro: ['fiveHour', 'sevenDay'],
  max: ['fiveHour', 'sevenDay'],
  ultra: ['sevenDay'],
};
/** A window the plan has but the CLI has not reported: reads as unused, with no reset time. */
const UNREPORTED: SubscriptionWindowDto = {
  utilization: 0,
  resetsAt: new Date(0).toISOString(),
  status: 'allowed',
};

/**
 * The window to draw, or null to hide it. A known plan shows its own windows (unused when there is no
 * current report) and any other window only while the CLI's report of it is current; an unknown plan
 * shows what the CLI reported.
 */
function windowToShow(
  key: WindowKey,
  subscription: SubscriptionDto | null,
  plan: SubscriptionPlan | null,
  now: Date,
): SubscriptionWindowDto | null {
  const reported = subscription?.[key] ?? null;
  if (plan === null) return reported;
  if (reported !== null && new Date(reported.resetsAt).getTime() > now.getTime()) return reported;
  return PLAN_WINDOWS[plan].includes(key) ? (reported ?? UNREPORTED) : null;
}

const levelOf = (ratio: number): Level =>
  ratio >= 1 ? 'full' : ratio >= WARNING ? 'warning' : 'ok';

interface RowProps {
  name: string;
  label: string;
  window: SubscriptionWindowDto;
  now: Date;
  /** `time` for the 5-hour window, `day` for the weekly one. */
  resetStyle: 'time' | 'day';
}

function WindowRow({ name, label, window, now, resetStyle }: RowProps) {
  const resets = new Date(window.resetsAt);
  // A window that has reset since the last report starts again from zero.
  const expired = resets.getTime() <= now.getTime();
  const ratio = expired ? 0 : Math.max(0, window.utilization);
  const percent = Math.min(100, Math.round(ratio * 100));
  const level = levelOf(ratio);
  const reset = expired
    ? null
    : resetStyle === 'time'
      ? timeFormat.format(resets)
      : dayFormat.format(resets);
  return (
    <span className={styles.row}>
      <span className={styles.text}>
        <span className={level === 'ok' ? undefined : styles[level]}>
          {label} {percent}%
        </span>
        {reset !== null ? <span className={styles.muted}>resets {reset}</span> : null}
      </span>
      <span
        role="progressbar"
        aria-label={`${name} limit used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className={styles.track}
      >
        <span className={`${styles.fill} ${styles[level]}`} style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

interface Props {
  /** Null until a run has reported the limits. */
  subscription: SubscriptionDto | null;
  /** Null when the engine cannot tell the plan. */
  plan?: SubscriptionPlan | null;
  usage: UsageDto;
  /** Test seam; defaults to the current time. */
  now?: Date;
}

/** The Claude plan and the limits it has (5 hours, the week), with Jarvis's daily budget as a muted line. */
export function SubscriptionMeter({ subscription, plan = null, usage, now = new Date() }: Props) {
  const fiveHour = windowToShow('fiveHour', subscription, plan, now);
  const sevenDay = windowToShow('sevenDay', subscription, plan, now);
  return (
    <Link to="/usage" className={styles.meter}>
      {plan !== null ? <span className={styles.daily}>{PLAN_NAMES[plan]}</span> : null}
      {fiveHour ? (
        <WindowRow name="5-hour" label="5h" window={fiveHour} now={now} resetStyle="time" />
      ) : null}
      {sevenDay ? (
        <WindowRow name="Weekly" label="Week" window={sevenDay} now={now} resetStyle="day" />
      ) : null}
      <span className={styles.daily}>
        Jarvis today {formatTokenCount(usage.todayTokens)} / {formatTokenCount(usage.budgetTokens)}
      </span>
    </Link>
  );
}
