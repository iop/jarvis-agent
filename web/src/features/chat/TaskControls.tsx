import { TASK_MODELS, type TaskModel, type ThreadDetailDto } from '@jarvis/shared';
import { useCanMutate, useConfig, useModelLabel, useSetTaskModel } from '../../api/queries';
import { Icon } from '../../components/Icon';
import { isTerminalStage } from './threadFilters';
import styles from './TaskControls.module.css';

/** A mark in the thread header while the task is held (DSP-11). */
export function HoldMark({ thread }: { thread: ThreadDetailDto }) {
  if (thread.taskId === null || !thread.held || isTerminalStage(thread.stage)) return null;
  return (
    <span className={styles.held} title="No worker run starts until you resume the task">
      ⏸ On hold
    </span>
  );
}

/**
 * The thread task's model, switchable from the composer. A new model applies from the task's next
 * worker run; once the task is over the selector only shows what it ran on.
 */
export function ModelSelect({ thread }: { thread: ThreadDetailDto }) {
  const canMutate = useCanMutate();
  const setModel = useSetTaskModel();
  const config = useConfig();
  const label = useModelLabel();
  const { taskId } = thread;
  if (taskId === null) return null;
  const over = isTerminalStage(thread.stage);
  // A task with no model of its own runs on the configured default; name it rather than leave a blank.
  const fallback = config.data?.valid ? config.data.config.models.worker : null;

  return (
    <span className={styles.modelWrap}>
      <select
        className={styles.model}
        aria-label="Model"
        title={
          over
            ? "The model the task's worker ran on"
            : "The model the task's worker runs on, from its next run"
        }
        value={thread.model ?? ''}
        disabled={over || !canMutate || setModel.isPending}
        onChange={(event) => setModel.mutate({ taskId, model: event.target.value as TaskModel })}
      >
        {thread.model === null ? (
          <option value="">{fallback ? `${label(fallback)} (default)` : 'Default model'}</option>
        ) : null}
        {TASK_MODELS.map((model) => (
          <option key={model} value={model}>
            {label(model)}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size="sm" className={styles.modelChevron} />
    </span>
  );
}
