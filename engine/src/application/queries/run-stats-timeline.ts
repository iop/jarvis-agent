import { TERMINAL_STAGES, type TaskStage } from '@jarvis/shared';
import type { Task, TaskEvent } from '../../domain/index.js';
import { hoursBetween } from './run-stats-text.js';
import { stageSpans } from './stage-spans.js';

/** One stay in a stage, with the cause that entered it and the one that ended it. */
export interface Stay {
  readonly stage: TaskStage;
  readonly enteredAt: string;
  readonly exitedAt: string | null;
  /** Hours in the stage; an open stay counts until now. */
  readonly hours: number;
  readonly cause: string | null;
  /** The cause of the next stage change, when there is one. */
  readonly exitCause: string | null;
  /** Next stage, null while the stay is open. */
  readonly then: TaskStage | null;
  /** The `reason` the stage change stored (Blocked: the question; Failed: why). */
  readonly reason: string | null;
}

export interface Timeline {
  readonly stays: readonly Stay[];
  /** When the task reached a terminal stage, or null. */
  readonly endedAt: string | null;
  readonly wallHours: number;
}

const isTerminal = (stage: TaskStage): boolean =>
  (TERMINAL_STAGES as readonly TaskStage[]).includes(stage);

const causeOf = (event: TaskEvent | undefined): string | null =>
  typeof event?.data['cause'] === 'string' ? event.data['cause'] : null;

/**
 * The reason a Blocked or Failed stage change stored, unless the owner wrote it: an owner's words
 * (a spec comment, a hold reason) are never returned (ADR-0034).
 */
export function agentOrEngineReason(event: TaskEvent | undefined): string | null {
  if (event === undefined || event.actor === 'owner') return null;
  const to = event.data['to'];
  const reason = event.data['reason'];
  return (to === 'Blocked' || to === 'Failed') && typeof reason === 'string' ? reason : null;
}

/**
 * ADR-0034: the task's stays from its stage spans. The last span, when terminal, is where the clock stops, so it
 * is not a stay; every other open span counts until `now`.
 */
export function timelineOf(
  task: Pick<Task, 'startedAt'>,
  journal: readonly TaskEvent[],
  now: string,
): Timeline {
  const changes = journal.filter((e) => e.type === 'stage_changed');
  const spans = stageSpans(task, journal);
  const stays: Stay[] = [];
  spans.forEach((span, i) => {
    // Only the last span ends the task: `owner_retry` brings a task back out of Failed.
    if (isTerminal(span.stage) && i === spans.length - 1) return;
    const raw = i === 0 ? undefined : changes[i - 1];
    stays.push({
      stage: span.stage,
      enteredAt: span.enteredAt,
      exitedAt: span.exitedAt,
      hours: hoursBetween(span.enteredAt, span.exitedAt ?? now),
      cause: causeOf(raw),
      exitCause: causeOf(changes[i]),
      then: spans[i + 1]?.stage ?? null,
      reason: agentOrEngineReason(raw),
    });
  });
  const last = spans.at(-1);
  const endedAt = last !== undefined && isTerminal(last.stage) ? last.enteredAt : null;
  return { stays, endedAt, wallHours: hoursBetween(task.startedAt, endedAt ?? now) };
}

export const isBlocked = (stay: Stay): boolean => stay.stage === 'Blocked';
export const isQuestion = (stay: Stay): boolean => isBlocked(stay) && stay.cause === 'ask_owner';
export const wasAnswered = (stay: Stay): boolean => stay.exitCause === 'owner_answered';
