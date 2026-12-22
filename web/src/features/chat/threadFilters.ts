import type { TaskStage, ThreadDto } from '@jarvis/shared';

export type ThreadFilter = 'all' | 'waiting' | 'active' | 'done' | 'archived';

export const FILTERS: { id: ThreadFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'waiting', label: 'Waiting for me' },
  { id: 'active', label: 'Active' },
  { id: 'done', label: 'Done' },
  { id: 'archived', label: 'Archived' },
];

const TERMINAL: readonly TaskStage[] = ['Done', 'Failed', 'Cancelled'];

export const isTerminalStage = (stage: TaskStage | null): boolean =>
  stage !== null && TERMINAL.includes(stage);

/**
 * `Active` includes threads without a task (a conversation is still going); `Done` is the terminal
 * stages. An archived thread shows under `Archived` and nowhere else.
 */
export function matchesFilter(thread: ThreadDto, filter: ThreadFilter): boolean {
  if (thread.archived !== (filter === 'archived')) return false;
  switch (filter) {
    case 'archived':
    case 'all':
      return true;
    case 'waiting':
      return thread.waitingForOwner;
    case 'active':
      return !isTerminalStage(thread.stage);
    case 'done':
      return isTerminalStage(thread.stage);
  }
}

export function filterThreads(threads: readonly ThreadDto[], filter: ThreadFilter): ThreadDto[] {
  return threads.filter((thread) => matchesFilter(thread, filter));
}

export type ThreadGroupId = 'waiting' | 'working' | 'settled';

export const GROUP_LABELS: Record<ThreadGroupId, string> = {
  waiting: 'Waiting for you',
  working: 'Working',
  settled: 'Settled',
};

/**
/** A conversation without a task stays in `Working` this long after its last activity. */
const IDLE_CHAT_MS = 24 * 60 * 60 * 1000;

/**
 * The sidebar group (GR-5): waiting for the owner first; a task in a terminal stage is settled, and so is
 * a conversation without a task that has been quiet for a day; everything else is still working.
 */
export function threadGroup(thread: ThreadDto, now: number = Date.now()): ThreadGroupId {
  if (thread.waitingForOwner) return 'waiting';
  const quiet = now - Date.parse(thread.lastActivityAt) > IDLE_CHAT_MS;
  if (thread.stage === null && !thread.working && quiet) return 'settled';
  return isTerminalStage(thread.stage) ? 'settled' : 'working';
}

/** Newest activity first. */
export function sortNewestFirst(threads: readonly ThreadDto[]): ThreadDto[] {
  return [...threads].sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt));
}

export interface ThreadGroup {
  id: ThreadGroupId;
  label: string;
  threads: ThreadDto[];
}

/** The three groups in display order, each newest first. A group may be empty. */
export function groupThreads(threads: readonly ThreadDto[]): ThreadGroup[] {
  return (['waiting', 'working', 'settled'] as const).map((id) => ({
    id,
    label: GROUP_LABELS[id],
    threads: sortNewestFirst(threads.filter((thread) => threadGroup(thread) === id)),
  }));
}

/** Search over title, task ID and repo, case-insensitive; an empty query keeps everything. */
export function matchesSearch(thread: ThreadDto, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  return [thread.title, thread.taskId, thread.repo].some((field) =>
    field?.toLowerCase().includes(needle),
  );
}

/** What the owner is asked to do, from the stage (GR-22): the DTO does not carry the pending kind. */
function waitingLabel(stage: TaskStage | null): string {
  if (stage === 'Spec Review') return 'Approve spec';
  if (stage === 'Blocked') return 'Question';
  return 'Waiting';
}

/**
 * The row's state label (GR-6), from what the thread DTO already carries. The step counter in
 * `Implementing 3/5` is not on the DTO, so an implementing task reads `Implementing`.
 */
export function threadStateLabel(thread: ThreadDto): string | null {
  if (thread.held) return 'On hold';
  if (thread.waitingForOwner) return waitingLabel(thread.stage);
  switch (thread.stage) {
    case null:
      return thread.working ? 'Working' : null;
    case 'PR Open':
      if (thread.working) return 'Thinking';
      return thread.prNumber !== null ? `PR #${thread.prNumber} open` : 'PR open';
    case 'Done':
      return thread.prNumber !== null ? `PR #${thread.prNumber} merged` : 'Done';
    default:
      return thread.stage;
  }
}

/** "14:32" in the viewer's zone. */
export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
