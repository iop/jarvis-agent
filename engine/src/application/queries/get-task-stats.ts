import {
  RUN_STATS_SECTION_LIMIT,
  RUN_STATS_SECTIONS,
  type RunStatsRefusal,
  type RunStatsSection,
  type TaskStage,
  type TaskStatsErrors,
  type TaskStatsQuestions,
  type TaskStatsRounds,
  type TaskStatsSection,
  type TaskStatsSummary,
  type TokenUsage,
} from '@jarvis/shared';
import type { PermissionRequest, Run, Task, TaskEvent } from '../../domain/index.js';
import type { Clock } from '../ports/clock.js';
import type { ToolFailure } from '../ports/run-repository.js';
import type { UnitOfWork } from '../ports/unit-of-work.js';
import type { RunIdentity } from '../run-identity.js';
import { researchCaller } from './run-stats-guard.js';
import {
  hoursBetween,
  roundHours,
  roundUsd,
  statText,
  statTextOrNull,
  TEXT_LIMITS,
} from './run-stats-text.js';
import { isBlocked, isQuestion, timelineOf, wasAnswered, type Stay } from './run-stats-timeline.js';
import { stageAt, stageSpans } from './stage-spans.js';

/** Journal rows that are an error of the engine or a run (ADR-0034, FR9). */
export const ERROR_EVENTS = [
  'run_stalled',
  'run_interrupted',
  'checks_unavailable',
  'push_failed',
  'pr_create_failed',
] as const;

const ROUND_EVENTS = [
  'checks_started',
  'checks_passed',
  'checks_failed',
  'check_skipped',
  'check_preexisting',
  'ci_completed',
  'ci_rerun',
  'ci_fix_round',
  'review_round',
  'worker_input',
] as const;
type RoundEvent = (typeof ROUND_EVENTS)[number];

const ZERO: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** Everything one task's statistics are computed from; never an owner message or a tool payload. */
interface Facts {
  readonly task: Task;
  readonly journal: readonly TaskEvent[];
  readonly runs: readonly Run[];
  readonly permissions: readonly PermissionRequest[];
  readonly failures: readonly ToolFailure[];
}

const count = (events: readonly TaskEvent[], type: string): number =>
  events.filter((e) => e.type === type).length;

const addTokens = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});

const wholeTokens = (t: TokenUsage): TokenUsage => ({
  input: Math.round(t.input),
  output: Math.round(t.output),
  cacheRead: Math.round(t.cacheRead),
  cacheWrite: Math.round(t.cacheWrite),
});

const capped = <T>(items: readonly T[]): { items: T[]; omitted: number } => ({
  items: items.slice(0, RUN_STATS_SECTION_LIMIT),
  omitted: Math.max(0, items.length - RUN_STATS_SECTION_LIMIT),
});

const notSuccess = (run: Run): boolean => run.stopReason !== null && run.stopReason !== 'success';

/**
 * ADR-0034 `task_stats`: statistics of one task's runs for a research worker. The summary is fixed in
 * size; a section lists details, at most 50 items. Reads only; writes nothing.
 */
export class GetTaskStats {
  constructor(private readonly deps: { readonly uow: UnitOfWork; readonly clock: Clock }) {}

  async execute(
    identity: RunIdentity,
    input: { readonly task: string; readonly section?: RunStatsSection | undefined },
  ): Promise<TaskStatsSummary | TaskStatsSection | RunStatsRefusal> {
    const facts = await this.deps.uow.run(async (tx) => {
      const caller = await researchCaller(tx, identity);
      if (!caller.ok) return caller;
      const task = await tx.tasks.get(input.task);
      if (task === null) {
        return {
          ok: false,
          reason: 'unknown_task',
          detail: `There is no task ${input.task}.`,
        } satisfies RunStatsRefusal;
      }
      const runs = await tx.runs.listByTask(task.id);
      return {
        task,
        journal: await tx.journal.list(task.id),
        runs,
        permissions: await tx.permissions.listByTask(task.id),
        failures: await tx.runs.toolFailures(runs.map((r) => r.id)),
      } satisfies Facts;
    });
    if ('ok' in facts) return facts;
    const now = this.deps.clock.now();
    switch (input.section) {
      case undefined:
        return summary(facts, now);
      case 'runs':
        return runsSection(facts);
      case 'questions':
        return questionsSection(facts, now);
      case 'rounds':
        return roundsSection(facts);
      case 'errors':
        return errorsSection(facts);
    }
  }
}

function phaseOf(task: Task, journal: readonly TaskEvent[]): (run: Run) => TaskStage | null {
  const spans = stageSpans(task, journal);
  return (run) => stageAt(spans, run.startedAt);
}

function permissionWait(p: PermissionRequest): number | null {
  return p.decidedAt === null ? null : hoursBetween(p.requestedAt, p.decidedAt);
}

function summary(facts: Facts, now: string): TaskStatsSummary {
  const { task, journal, runs, permissions, failures } = facts;
  const timeline = timelineOf(task, journal, now);
  const openStay = timeline.endedAt === null ? timeline.stays.at(-1) : undefined;

  const stages = new Map<TaskStage, { hours: number; stays: number; open: boolean }>();
  for (const stay of timeline.stays) {
    const row = stages.get(stay.stage) ?? { hours: 0, stays: 0, open: false };
    stages.set(stay.stage, {
      hours: row.hours + stay.hours,
      stays: row.stays + 1,
      open: row.open || stay === openStay,
    });
  }
  const longest = timeline.stays.reduce<Stay | null>(
    (best, stay) => (best === null || stay.hours > best.hours ? stay : best),
    null,
  );

  const phase = phaseOf(task, journal);
  const byPhase = new Map<
    TaskStage | null,
    { runs: number; turns: number; costUsd: number; tokens: TokenUsage }
  >();
  for (const run of runs) {
    const key = phase(run);
    const row = byPhase.get(key) ?? { runs: 0, turns: 0, costUsd: 0, tokens: ZERO };
    byPhase.set(key, {
      runs: row.runs + 1,
      turns: row.turns + run.turns,
      costUsd: row.costUsd + run.costUsd,
      tokens: addTokens(row.tokens, run.usage),
    });
  }
  const stopReasons: Record<string, number> = {};
  for (const run of runs) {
    const key = run.stopReason ?? 'running';
    stopReasons[key] = (stopReasons[key] ?? 0) + 1;
  }

  const blocked = timeline.stays.filter(isBlocked);
  const ci = journal.filter((e) => e.type === 'ci_completed');
  const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

  return {
    ok: true,
    task: {
      id: task.id,
      kind: task.kind,
      stage: task.stage,
      title: statText(task.title, TEXT_LIMITS.title),
      startedAt: task.startedAt,
      endedAt: timeline.endedAt,
      wallHours: timeline.wallHours,
    },
    stages: [...stages].map(([stage, row]) => ({
      stage,
      hours: roundHours(row.hours),
      stays: row.stays,
      open: row.open,
    })),
    longestStay:
      longest === null
        ? null
        : {
            stage: longest.stage,
            hours: longest.hours,
            enteredAt: longest.enteredAt,
            cause: longest.cause,
            open: longest === openStay,
          },
    runs: {
      runs: runs.length,
      sessions: new Set(runs.map((r) => r.sessionId)).size,
      turns: sum(runs.map((r) => r.turns)),
      costUsd: roundUsd(sum(runs.map((r) => r.costUsd))),
      tokens: wholeTokens(runs.reduce((t, r) => addTokens(t, r.usage), ZERO)),
      models: [...new Set(runs.flatMap((r) => Object.keys(r.modelUsage)))],
      stopReasons,
      byPhase: [...byPhase].map(([key, row]) => ({
        phase: key,
        runs: row.runs,
        turns: row.turns,
        costUsd: roundUsd(row.costUsd),
        tokens: wholeTokens(row.tokens),
      })),
    },
    questions: {
      count: blocked.filter(isQuestion).length,
      blockedStays: blocked.length,
      answered: blocked.filter(wasAnswered).length,
      waitHours: roundHours(sum(blocked.map((s) => s.hours))),
      permissionCards: permissions.length,
      permissionWaitHours: roundHours(sum(permissions.map((p) => permissionWait(p) ?? 0))),
    },
    rounds: {
      checkAttempts: count(journal, 'checks_started'),
      checksFailed: count(journal, 'checks_failed'),
      ciRuns: ci.length,
      ciFailed: ci.filter((e) => e.data['conclusion'] !== 'success').length,
      ciReruns: count(journal, 'ci_rerun'),
      ciFixRounds: count(journal, 'ci_fix_round'),
      reviewRounds: count(journal, 'review_round'),
    },
    errors: {
      runsNotSuccess: runs.filter(notSuccess).length,
      toolErrors: sum(failures.map((f) => f.errors)),
      permissionDenied: permissions.filter((p) => p.status === 'deny').length,
      permissionTimedOut: permissions.filter((p) => p.status === 'timeout').length,
      jarvisRefusals: sum(failures.flatMap((f) => Object.values(f.refusals))),
      journalErrors: journal.filter((e) => (ERROR_EVENTS as readonly string[]).includes(e.type))
        .length,
    },
    sections: [...RUN_STATS_SECTIONS],
  };
}

function runsSection({ task, journal, runs }: Facts): TaskStatsSection {
  const phase = phaseOf(task, journal);
  return {
    ok: true,
    task: task.id,
    section: 'runs',
    runs: capped(
      runs.map((run) => ({
        id: run.id,
        role: run.role,
        phase: phase(run),
        startedAt: run.startedAt,
        minutes:
          run.finishedAt === null
            ? null
            : Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 6_000) / 10,
        models: Object.keys(run.modelUsage),
        turns: run.turns,
        costUsd: roundUsd(run.costUsd),
        tokens: wholeTokens(run.usage),
        status: run.status,
        stopReason: run.stopReason,
        error: statTextOrNull(run.error, TEXT_LIMITS.error),
      })),
    ),
  };
}

function questionsSection({ task, journal, permissions }: Facts, now: string): TaskStatsQuestions {
  const blocked = timelineOf(task, journal, now).stays.filter(isBlocked);
  return {
    ok: true,
    task: task.id,
    section: 'questions',
    blocked: capped(
      blocked.map((stay) => ({
        at: stay.enteredAt,
        cause: stay.cause,
        question: statTextOrNull(stay.reason, TEXT_LIMITS.question),
        answered: wasAnswered(stay),
        waitHours: stay.hours,
        then: stay.then,
      })),
    ),
    // The tool name and outcome only: a permission's input can hold anything.
    permissions: capped(
      permissions.map((p) => ({
        at: p.requestedAt,
        tool: p.tool,
        outcome: p.status,
        waitHours: permissionWait(p),
      })),
    ),
  };
}

const numberField = (data: TaskEvent['data'], key: string): { [k: string]: number } =>
  typeof data[key] === 'number' ? { [key]: data[key] } : {};

/** Commands of a red gate attempt: the results with a non-zero exit. */
function redCommands(data: TaskEvent['data']): string[] {
  const results = Array.isArray(data['results']) ? (data['results'] as unknown[]) : [];
  return results.flatMap((r) => {
    if (typeof r !== 'object' || r === null) return [];
    const { command, exitCode } = r as { command?: unknown; exitCode?: unknown };
    return typeof command === 'string' && exitCode !== 0
      ? [statText(command, TEXT_LIMITS.reason)]
      : [];
  });
}

function roundItem(event: TaskEvent): TaskStatsRounds['events']['items'][number] {
  const { data } = event;
  const type = event.type as RoundEvent;
  const base = { at: event.at, type };
  switch (type) {
    case 'checks_started':
    case 'checks_passed':
      return { ...base, ...numberField(data, 'attempt') };
    case 'checks_failed':
      return {
        ...base,
        ...numberField(data, 'attempt'),
        ...numberField(data, 'max'),
        commands: redCommands(data),
      };
    case 'check_skipped':
    case 'check_preexisting':
      return {
        ...base,
        commands:
          typeof data['command'] === 'string'
            ? [statText(data['command'], TEXT_LIMITS.reason)]
            : [],
      };
    case 'ci_completed': {
      const failed = data['failedChecks'];
      return {
        ...base,
        conclusion: String(data['conclusion']),
        ...(data['conclusion'] === 'success'
          ? {}
          : {
              failedChecks: Array.isArray(failed)
                ? failed.map((name) => statText(String(name), TEXT_LIMITS.reason))
                : null,
            }),
      };
    }
    case 'ci_rerun':
      return base;
    case 'ci_fix_round':
    case 'review_round':
      return { ...base, ...numberField(data, 'round'), ...numberField(data, 'max') };
    case 'worker_input': {
      // Only the cause codes; the message itself is not read.
      const source = Array.isArray(data['source']) ? data['source'].map(String) : [];
      return { ...base, cause: source.join(',') };
    }
  }
}

function roundsSection({ task, journal }: Facts): TaskStatsRounds {
  const events = journal.filter((e) => (ROUND_EVENTS as readonly string[]).includes(e.type));
  return { ok: true, task: task.id, section: 'rounds', events: capped(events.map(roundItem)) };
}

function errorsSection({ task, journal, runs, permissions, failures }: Facts): TaskStatsErrors {
  const phase = phaseOf(task, journal);
  const tools = new Map<
    string,
    { errors: number; permissionDenied: number; permissionTimedOut: number }
  >();
  const tool = (name: string) => {
    const row = tools.get(name) ?? { errors: 0, permissionDenied: 0, permissionTimedOut: 0 };
    tools.set(name, row);
    return row;
  };
  const refusals = new Map<string, { tool: string; reason: string; count: number }>();
  for (const failure of failures) {
    if (failure.errors > 0) tool(failure.tool).errors += failure.errors;
    for (const [reason, n] of Object.entries(failure.refusals)) {
      const key = `${failure.tool} ${reason}`;
      const row = refusals.get(key) ?? { tool: failure.tool, reason, count: 0 };
      refusals.set(key, { ...row, count: row.count + n });
    }
  }
  for (const p of permissions) {
    if (p.status === 'deny') tool(p.tool).permissionDenied += 1;
    if (p.status === 'timeout') tool(p.tool).permissionTimedOut += 1;
  }
  const journalErrors: Record<string, number> = {};
  for (const type of ERROR_EVENTS) {
    const n = count(journal, type);
    if (n > 0) journalErrors[type] = n;
  }
  const total = (row: { errors: number; permissionDenied: number; permissionTimedOut: number }) =>
    row.errors + row.permissionDenied + row.permissionTimedOut;
  return {
    ok: true,
    task: task.id,
    section: 'errors',
    runs: capped(
      runs.filter(notSuccess).map((run) => ({
        id: run.id,
        phase: phase(run),
        status: run.status,
        stopReason: run.stopReason,
        error: statTextOrNull(run.error, TEXT_LIMITS.error),
      })),
    ),
    tools: [...tools]
      .map(([name, row]) => ({ tool: name, ...row }))
      .sort((a, b) => total(b) - total(a) || a.tool.localeCompare(b.tool)),
    jarvisRefusals: [...refusals.values()].sort((a, b) => b.count - a.count),
    journal: journalErrors,
  };
}
