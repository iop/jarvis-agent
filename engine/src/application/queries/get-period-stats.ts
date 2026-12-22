import {
  PERIOD_STATS_DEFAULT_DAYS,
  PERIOD_STATS_MAX_DAYS,
  type PeriodStats,
  type RunStatsRefusal,
  type TaskKind,
} from '@jarvis/shared';
import type { Run, Task, TaskEvent } from '../../domain/index.js';
import type { Clock } from '../ports/clock.js';
import type { ToolFailure } from '../ports/run-repository.js';
import type { UnitOfWork } from '../ports/unit-of-work.js';
import type { RunIdentity } from '../run-identity.js';
import { researchCaller } from './run-stats-guard.js';
import { roundHours, roundUsd, statText, TEXT_LIMITS } from './run-stats-text.js';
import {
  agentOrEngineReason,
  isBlocked,
  isQuestion,
  timelineOf,
  type Timeline,
} from './run-stats-timeline.js';

const DAY_MS = 86_400_000;
const DEFAULT_TOP = 5;
/** Distinct Failed reasons kept per cause. */
const REASONS_PER_CAUSE = 3;

export interface PeriodStatsInput {
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly kind?: TaskKind | undefined;
  readonly top?: number | undefined;
}

interface TaskFacts {
  readonly task: Task;
  readonly timeline: Timeline;
  readonly runs: readonly Run[];
  readonly journal: readonly TaskEvent[];
  readonly costUsd: number;
  readonly turns: number;
  readonly blockedHours: number;
  readonly blockedStays: number;
  readonly questions: number;
}

/** The middle value (the mean of the two middle ones for an even count), or null for none. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);
const bump = (map: Record<string, number>, key: string, by = 1): void => {
  map[key] = (map[key] ?? 0) + by;
};

/**
 * ADR-0034 `period_stats`: a summary over the tasks started in `[from, to)` for a research worker.
 * Reads only; writes nothing.
 */
export class GetPeriodStats {
  constructor(private readonly deps: { readonly uow: UnitOfWork; readonly clock: Clock }) {}

  async execute(
    identity: RunIdentity,
    input: PeriodStatsInput,
  ): Promise<PeriodStats | RunStatsRefusal> {
    const now = this.deps.clock.now();
    const to = Date.parse(input.to ?? now);
    const from =
      input.from === undefined ? to - PERIOD_STATS_DEFAULT_DAYS * DAY_MS : Date.parse(input.from);
    const invalid = !(from < to) || to - from > PERIOD_STATS_MAX_DAYS * DAY_MS;

    const loaded = await this.deps.uow.run(async (tx) => {
      // The caller first: a worker that may not read statistics learns nothing else (AC2).
      const caller = await researchCaller(tx, identity);
      if (!caller.ok) return caller;
      if (invalid) {
        return {
          ok: false,
          reason: 'invalid_window',
          detail: `\`from\` must be before \`to\`, at most ${PERIOD_STATS_MAX_DAYS} days apart.`,
        } satisfies RunStatsRefusal;
      }
      const window = { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
      // shortcut: in-memory filter over all tasks and one runs query per task; move to SQL windows
      // when tasks reach thousands.
      const tasks = (await tx.tasks.listAll()).filter(
        (t) =>
          t.startedAt >= window.from &&
          t.startedAt < window.to &&
          (input.kind === undefined || t.kind === input.kind),
      );
      const changes = await tx.journal.ofTypesSince(['stage_changed'], window.from);
      const runs = new Map<string, readonly Run[]>();
      for (const task of tasks) runs.set(task.id, await tx.runs.listByTask(task.id));
      const failures = await tx.runs.toolFailures([...runs.values()].flat().map((r) => r.id));
      return { window, tasks, changes, runs, failures };
    });
    if ('ok' in loaded) return loaded;
    const { window } = loaded;

    const facts = loaded.tasks.map((task): TaskFacts => {
      const journal = loaded.changes.filter((e) => e.taskId === task.id);
      const timeline = timelineOf(task, journal, now);
      const runs = loaded.runs.get(task.id) ?? [];
      const blocked = timeline.stays.filter(isBlocked);
      return {
        task,
        timeline,
        runs,
        journal,
        costUsd: sum(runs.map((r) => r.costUsd)),
        turns: sum(runs.map((r) => r.turns)),
        blockedHours: sum(blocked.map((s) => s.hours)),
        blockedStays: blocked.length,
        questions: blocked.filter(isQuestion).length,
      };
    });
    const top = input.top ?? DEFAULT_TOP;
    return {
      ok: true,
      ...window,
      tasks: counts(facts),
      medians: medians(facts),
      top: {
        costly: [...facts]
          .sort((a, b) => b.costUsd - a.costUsd)
          .slice(0, top)
          .map((f) => ({
            id: f.task.id,
            kind: f.task.kind,
            costUsd: roundUsd(f.costUsd),
            runs: f.runs.length,
          })),
        longest: [...facts]
          .sort((a, b) => b.timeline.wallHours - a.timeline.wallHours)
          .slice(0, top)
          .map((f) => ({
            id: f.task.id,
            wallHours: f.timeline.wallHours,
            open: f.timeline.endedAt === null,
          })),
        blocked: facts
          .filter((f) => f.blockedStays > 0)
          .sort((a, b) => b.blockedHours - a.blockedHours)
          .slice(0, top)
          .map((f) => ({
            id: f.task.id,
            blockedHours: roundHours(f.blockedHours),
            stays: f.blockedStays,
          })),
      },
      blockedCauses: blockedCauses(facts),
      failedCauses: failedCauses(facts),
      stopReasons: stopReasons(facts),
      toolFailures: toolFailures(loaded.failures, top),
    };
  }
}

function counts(facts: readonly TaskFacts[]): PeriodStats['tasks'] {
  const byKind: Record<string, number> = {};
  const byEnd: Record<string, number> = {};
  for (const { task, timeline } of facts) {
    bump(byKind, task.kind);
    bump(byEnd, timeline.endedAt === null ? 'open' : task.stage);
  }
  return { count: facts.length, byKind, byEnd };
}

function medians(facts: readonly TaskFacts[]): PeriodStats['medians'] {
  const of = (pick: (f: TaskFacts) => number, from = facts) => median(from.map(pick));
  const closed = facts.filter((f) => f.timeline.endedAt !== null);
  const wall = of((f) => f.timeline.wallHours, closed);
  const cost = of((f) => f.costUsd);
  const blocked = of((f) => f.blockedHours);
  return {
    costUsd: cost === null ? null : roundUsd(cost),
    runs: of((f) => f.runs.length),
    turns: of((f) => f.turns),
    wallHoursClosed: wall === null ? null : roundHours(wall),
    blockedHours: blocked === null ? null : roundHours(blocked),
    questions: of((f) => f.questions),
  };
}

function blockedCauses(facts: readonly TaskFacts[]): PeriodStats['blockedCauses'] {
  const causes = new Map<string, { count: number; hours: number }>();
  for (const stay of facts.flatMap((f) => f.timeline.stays.filter(isBlocked))) {
    const key = stay.cause ?? 'unknown';
    const row = causes.get(key) ?? { count: 0, hours: 0 };
    causes.set(key, { count: row.count + 1, hours: row.hours + stay.hours });
  }
  return [...causes]
    .map(([cause, row]) => ({ cause, count: row.count, hours: roundHours(row.hours) }))
    .sort((a, b) => b.count - a.count || b.hours - a.hours);
}

function failedCauses(facts: readonly TaskFacts[]): PeriodStats['failedCauses'] {
  const causes = new Map<string, { count: number; reasons: Set<string> }>();
  for (const { task, journal } of facts) {
    if (task.stage !== 'Failed') continue;
    const entered = journal.filter((e) => e.data['to'] === 'Failed').at(-1);
    const cause = typeof entered?.data['cause'] === 'string' ? entered.data['cause'] : 'unknown';
    const row = causes.get(cause) ?? { count: 0, reasons: new Set<string>() };
    const reason = agentOrEngineReason(entered);
    if (reason !== null && row.reasons.size < REASONS_PER_CAUSE) {
      row.reasons.add(statText(reason, TEXT_LIMITS.reason));
    }
    causes.set(cause, { ...row, count: row.count + 1 });
  }
  return [...causes]
    .map(([cause, row]) => ({ cause, count: row.count, reasons: [...row.reasons] }))
    .sort((a, b) => b.count - a.count);
}

function stopReasons(facts: readonly TaskFacts[]): Record<string, number> {
  const found: Record<string, number> = {};
  for (const run of facts.flatMap((f) => f.runs)) bump(found, run.stopReason ?? 'running');
  return found;
}

function toolFailures(failures: readonly ToolFailure[], top: number): PeriodStats['toolFailures'] {
  const tools = new Map<string, { errors: number; refusals: number }>();
  for (const failure of failures) {
    const row = tools.get(failure.tool) ?? { errors: 0, refusals: 0 };
    tools.set(failure.tool, {
      errors: row.errors + failure.errors,
      refusals: row.refusals + sum(Object.values(failure.refusals)),
    });
  }
  return [...tools]
    .map(([tool, row]) => ({ tool, ...row }))
    .sort((a, b) => b.errors + b.refusals - (a.errors + a.refusals) || a.tool.localeCompare(b.tool))
    .slice(0, top);
}
