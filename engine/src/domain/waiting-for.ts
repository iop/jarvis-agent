import type { WaitingFor } from '@jarvis/shared';
import { isTerminal, type Task } from './task.js';

export interface WaitingForInput {
  /** The task has work to run but no worker slot yet. */
  readonly queued: boolean;
  /** A decision, question or permission card for this task is unanswered. */
  readonly pendingOwnerCard: boolean;
  /** CI of the current head is green; the open PR is then waiting for review. Defaults to false. */
  readonly ciGreen?: boolean;
  /** No worker run is live for the task. Defaults to false (a caller that does not know). */
  readonly noLiveRun?: boolean;
}

/** Stages where a worker run carries the task on; with no run live or queued, nobody does. */
const WORKER_STAGES: readonly Task['stage'][] = ['Context', 'Implementing', 'Reviewing', 'Fixing'];

/** Derived, never stored (plan "Task stages"). */
export function waitingFor(task: Pick<Task, 'stage'>, input: WaitingForInput): WaitingFor {
  if (isTerminal(task.stage)) return '—';
  if (task.stage === 'Spec Review' || task.stage === 'Blocked' || input.pendingOwnerCard) {
    return 'owner';
  }
  if (input.queued) return 'worker slot';
  if (task.stage === 'PR Open') return input.ciGreen === true ? 'review' : 'ci';
  // A working stage with no run live or queued (auto-continue used up): only the owner moves it on.
  if (input.noLiveRun === true && WORKER_STAGES.includes(task.stage)) return 'owner';
  return '—';
}
