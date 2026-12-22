import type { TaskKind, TaskStage } from '@jarvis/shared';

export const SEGMENTS = ['Context', 'Spec', 'Plan', 'Impl', 'Verify', 'Review', 'PR'] as const;

/** docs/specs/research-tasks.md: a research task has no spec, plan, code, checks or PR. */
export const RESEARCH_SEGMENTS = ['Intake', 'Researching', 'Done'] as const;

/** The segments a kind of task shows. */
export function segmentsOf(kind: TaskKind = 'build'): readonly string[] {
  return kind === 'research' ? RESEARCH_SEGMENTS : SEGMENTS;
}

export type SegmentState = 'done' | 'current' | 'pending';

/**
 * The state of each of the seven segments for a stage. Spec and plan are approved together, so both
 * are current while the task waits in `Spec Review`. A halted task (Blocked, Failed, Cancelled) does
 * not say where it stopped, so none of its segments is current.
 */
export function segmentStates(stage: TaskStage, kind: TaskKind = 'build'): SegmentState[] {
  if (kind === 'research') return researchStates(stage);
  if (stage === 'Done') return SEGMENTS.map(() => 'done');
  const at = (current: number[]): SegmentState[] =>
    SEGMENTS.map((_, index) =>
      current.includes(index) ? 'current' : index < Math.min(...current) ? 'done' : 'pending',
    );
  switch (stage) {
    case 'Intake':
      return SEGMENTS.map(() => 'pending');
    case 'Context':
      return at([0]);
    case 'Spec Review':
      return at([1, 2]);
    case 'Implementing':
    case 'Fixing':
      return at([3]);
    case 'Verifying':
      return at([4]);
    case 'Reviewing':
      return at([5]);
    case 'PR Open':
      return at([6]);
    case 'Blocked':
    case 'Failed':
    case 'Cancelled':
      return SEGMENTS.map(() => 'pending');
  }
}

/** Intake, Researching (the stored `Context` stage), Done. */
function researchStates(stage: TaskStage): SegmentState[] {
  switch (stage) {
    case 'Intake':
      return ['current', 'pending', 'pending'];
    case 'Context':
      return ['done', 'current', 'pending'];
    case 'Done':
      return ['done', 'done', 'done'];
    default:
      return ['pending', 'pending', 'pending'];
  }
}

export interface ChecklistItem {
  text: string;
  done: boolean;
}

/** The `- [ ]` / `- [x]` lines of a `tasks.md`. */
export function parseChecklist(markdown: string | null): ChecklistItem[] {
  if (markdown === null) return [];
  const items: ChecklistItem[] = [];
  for (const line of markdown.split('\n')) {
    const match = /^\s*[-*]\s+\[([ xX])\]\s+(.+?)\s*$/.exec(line);
    if (match?.[2]) items.push({ text: match[2], done: match[1] !== ' ' });
  }
  return items;
}
