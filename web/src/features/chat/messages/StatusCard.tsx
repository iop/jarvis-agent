import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { ActiveRunDto, TaskStage } from '@jarvis/shared';
import { useArtifact, useCanMutate, useStopTask } from '../../../api/queries';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon, type IconName } from '../../../components/Icon';
import { SegmentBar } from '../../../components/SegmentBar';
import { StageBadge } from '../../../components/StageBadge';
import { elapsedMs, formatDuration } from '../../tasks/format';
import styles from './StatusCard.module.css';
import { parseChecklist } from './statusModel';
import type { CardProps } from './types';

const HAS_TASKS_FILE: readonly TaskStage[] = [
  'Implementing',
  'Verifying',
  'Reviewing',
  'PR Open',
  'Fixing',
  'Done',
];

function stageIcon(stage: TaskStage): IconName {
  if (stage === 'Done') return 'check';
  if (stage === 'Blocked' || stage === 'Failed' || stage === 'Cancelled') return 'warning';
  return 'live';
}

interface StatusCardProps extends Pick<CardProps<'status'>, 'message'> {
  /** The run working in the thread now; its latest tool call is the "running command". */
  activeRun?: ActiveRunDto | null;
}

/** GR-10. One card per task; the engine updates the same message, so the list key (message id) keeps it in place. */
export function StatusCard({ message, activeRun = null }: StatusCardProps) {
  const { taskId, kind, stage, workerSessionId, startedAt, steps, checks, ciFixes, reviews } =
    message.body;
  const canMutate = useCanMutate();
  const stop = useStopTask();
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const closed = stage === 'Done' || stage === 'Failed' || stage === 'Cancelled';
  const running = activeRun !== null && activeRun.taskId === taskId ? activeRun : null;
  const subLine = steps.find((step) => step.state === 'active')?.label ?? null;

  return (
    <article
      className={styles.card}
      aria-label={`Status of ${taskId}`}
      data-status-card={taskId}
      tabIndex={-1}
    >
      <div className={styles.head}>
        <span className={`${styles.icon} ${closed ? '' : styles.live}`} aria-hidden="true">
          <Icon name={stageIcon(stage)} />
        </span>
        <div className={styles.headText}>
          <p className={styles.stage}>
            <span className={styles.id}>{taskId}</span> <StageBadge stage={stage} kind={kind} />
          </p>
          {subLine ? <p className={styles.sub}>{subLine}</p> : null}
        </div>
        {startedAt !== null && !closed ? (
          <span className={styles.elapsed}>
            elapsed {formatDuration(elapsedMs(startedAt, null, now))}
          </span>
        ) : null}
      </div>

      <SegmentBar stage={stage} kind={kind} />

      {kind === 'research' ? null : (
        <div className={styles.counters}>
          <span>
            checks {checks.used}/{checks.max}
          </span>
          <span>
            CI fixes {ciFixes.used}/{ciFixes.max}
          </span>
          <span>
            reviews {reviews.used}/{reviews.max}
          </span>
        </div>
      )}

      {HAS_TASKS_FILE.includes(stage) ? <Checklist taskId={taskId} /> : null}

      <div className={styles.footer}>
        {running?.tool ? (
          <code className={styles.command} title={running.tool}>
            {running.tool}
          </code>
        ) : (
          <span className={styles.command} />
        )}
        <Link className={styles.small} to={`/tasks/${encodeURIComponent(taskId)}`}>
          Open task →
        </Link>
        {workerSessionId !== null ? (
          <Link className={styles.small} to={`/sessions/${encodeURIComponent(workerSessionId)}`}>
            Console
          </Link>
        ) : null}
        {running ? (
          <button
            type="button"
            className={`${styles.small} ${styles.stop}`}
            disabled={!canMutate || stop.isPending}
            onClick={() => setConfirming(true)}
          >
            <Icon name="stop" size="sm" /> Stop
          </button>
        ) : null}
      </div>
      {stop.error ? <p className={styles.error}>Could not stop: {stop.error.message}</p> : null}

      <ConfirmDialog
        open={confirming}
        destructive
        title={`Stop the worker of ${taskId}?`}
        description="The current run ends; you can retry the stage afterwards."
        confirmLabel="Stop worker"
        onConfirm={() => {
          setConfirming(false);
          stop.mutate(taskId);
        }}
        onCancel={() => setConfirming(false)}
      />
    </article>
  );
}

/** The `tasks.md` checklist, when the file exists and has checkbox lines. */
function Checklist({ taskId }: { taskId: string }) {
  const artifact = useArtifact(taskId, 'tasks.md');
  const items = parseChecklist(artifact.data?.exists ? artifact.data.content : null);
  if (items.length === 0) return null;
  const finished = items.filter((item) => item.done).length;
  return (
    <div className={styles.checklist}>
      <p className={styles.checkHead}>
        Tasks{' '}
        <span className={styles.count}>
          {finished}/{items.length}
        </span>
      </p>
      <ul className={styles.checkList} aria-label="Tasks checklist">
        {items.map((item, index) => (
          <li key={`${index}-${item.text}`} className={item.done ? styles.itemDone : undefined}>
            <span aria-hidden="true">{item.done ? '✓' : '○'}</span> {item.text}
            <span className="visually-hidden"> ({item.done ? 'done' : 'to do'})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
