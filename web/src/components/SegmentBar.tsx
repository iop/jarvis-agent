import type { TaskKind, TaskStage } from '@jarvis/shared';
import { segmentsOf, segmentStates } from '../features/chat/messages/statusModel';
import styles from './SegmentBar.module.css';

const STATE_TEXT = { done: 'done', current: 'in progress', pending: 'not started' } as const;

/** The seven-segment progress bar of a task: Context, Spec, Plan, Impl, Verify, Review, PR (GR-10, GR-14). */
export function SegmentBar({ stage, kind = 'build' }: { stage: TaskStage; kind?: TaskKind }) {
  const segments = segmentsOf(kind);
  const states = segmentStates(stage, kind);
  const done = states.filter((state) => state === 'done').length;
  return (
    <>
      <ol
        className={styles.bar}
        aria-label="Task progress"
        style={{ gridTemplateColumns: `repeat(${segments.length}, minmax(0, 1fr))` }}
      >
        {segments.map((label, index) => {
          const state = states[index] ?? 'pending';
          return (
            <li
              key={label}
              className={`${styles.segment} ${styles[state]}`}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span className={styles.fill} aria-hidden="true" />
              <span className={styles.label}>
                <span aria-hidden="true" className={styles.glyph}>
                  {state === 'done' ? '✓' : state === 'current' ? '●' : '○'}
                </span>
                <span className={styles.name}>{label}</span>
                <span className="visually-hidden"> ({STATE_TEXT[state]})</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="visually-hidden">
        {done} of {segments.length} stages done.
      </p>
    </>
  );
}
