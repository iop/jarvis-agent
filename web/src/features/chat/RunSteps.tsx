import type { ChildRunStep, RunStep, RunStepKind, RunStepStatus } from '@jarvis/shared';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/Icon';
import { elapsedMs, formatDuration, formatTokenCount } from '../tasks/format';
import styles from './RunSteps.module.css';

const KIND_ICON: Record<RunStepKind, IconName> = { subagent: 'bot', skill: 'capabilities' };
const STATE_GLYPH: Record<RunStepStatus, string> = {
  running: '●',
  done: '✓',
  failed: '✕',
  interrupted: '○',
};

const timeFormat = new Intl.DateTimeFormat('en', { timeStyle: 'short' });

/** The subagents and skills a run used, under its row; a subagent's own steps are indented. */
export function RunSteps({
  steps,
  now,
  hrefOf,
}: {
  steps: readonly RunStep[];
  now: Date;
  /** Where a top-level step opens: the run's console at that call. */
  hrefOf?: (step: RunStep) => string;
}) {
  if (steps.length === 0) return null;
  return (
    <ul className={styles.steps} aria-label="Subagents and skills">
      {steps.map((step) => (
        <li key={step.toolUseId}>
          {hrefOf === undefined ? (
            <StepRow step={step} now={now} />
          ) : (
            <Link
              className={styles.link}
              to={hrefOf(step)}
              title={`Open ${step.name} in the run's console`}
            >
              <StepRow step={step} now={now} />
            </Link>
          )}
          {step.children.length === 0 ? null : (
            <ul className={styles.steps} aria-label={`Used by ${step.name}`}>
              {step.children.map((child) => (
                <li key={child.toolUseId}>
                  <StepRow step={child} now={now} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function StepRow({ step, now }: { step: ChildRunStep; now: Date }) {
  // A call that never returned has no duration of its own.
  const timed = step.endedAt !== undefined || step.status === 'running';
  return (
    <div className={styles.step}>
      <span className={`${styles.glyph} ${styles[step.status]}`}>
        <span aria-hidden="true">{STATE_GLYPH[step.status]}</span>
        <span className={styles.srOnly}>{step.status}</span>
      </span>
      <Icon name={KIND_ICON[step.kind]} size="sm" label={step.kind} className={styles.kind} />
      <span className={styles.name} title={step.name}>
        {step.name}
      </span>
      <span className={styles.times}>
        <time dateTime={step.startedAt}>{timeFormat.format(new Date(step.startedAt))}</time>
        {' · '}
        {timed ? formatDuration(elapsedMs(step.startedAt, step.endedAt ?? null, now)) : '—'}
        {step.tokens === undefined ? null : ` · ${formatTokenCount(step.tokens)} tok`}
      </span>
      {step.description === undefined ? null : (
        <span className={styles.description} title={step.description}>
          {step.description}
        </span>
      )}
    </div>
  );
}
