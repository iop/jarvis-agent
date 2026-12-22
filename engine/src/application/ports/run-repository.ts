import type { Role, RunEvent, TaskStage, TokenUsage, UsageGroupBy } from '@jarvis/shared';
import type { IsoTime, Run } from '../../domain/index.js';
import type { RunEventBody } from './agent-runner.js';

/** How many runs a task had and what they cost (Tasks list). */
export interface RunTotals {
  readonly runCount: number;
  readonly costUsd: number;
  /** Input, output, cache writes and cache reads of every run of the task, together. */
  readonly tokens: number;
}

/** Estimated cost since a point in time, split for the Config screen. Every role is present. */
export interface UsageBreakdown {
  readonly byRole: Readonly<Record<Role, number>>;
  /** Most expensive first; runs without a task are not listed. */
  readonly byTask: readonly { readonly taskId: string; readonly costUsd: number }[];
}

/** The half-open window `[from, to)` on `started_at`. */
export interface UsageWindow {
  readonly from: IsoTime;
  readonly to: IsoTime;
}

/** What a set of runs consumed. */
export interface UsageFigures {
  readonly runs: number;
  readonly costUsd: number;
  readonly turns: number;
  readonly tokens: TokenUsage;
  /** Runs per ending; a run still going is counted under `running`. */
  readonly stopReasons: Readonly<Record<string, number>>;
  /** Finished runs only. */
  readonly durationMs: number;
}

/** One group of a usage report. `session` rows carry role/thread/task, `task` rows the stage. */
export interface UsageGroup extends UsageFigures {
  readonly key: string;
  readonly role?: Role;
  readonly threadId?: string;
  readonly taskId?: string | null;
  readonly stage?: TaskStage;
}

export interface UsageAggregate {
  readonly rows: readonly UsageGroup[];
  /** Over every run in the window, whatever the grouping. */
  readonly total: UsageFigures;
}

/**
 * Failed tool calls of one run and tool (ADR-0034): `errors` counts `tool_result` rows with `isError`;
 * `refusals` counts, by reason code, the `{"ok": false, "reason": "<code>"}` answers of Jarvis tools.
 * Never carries any result content.
 */
export interface ToolFailure {
  readonly runId: string;
  readonly tool: string;
  readonly errors: number;
  readonly refusals: Readonly<Record<string, number>>;
}

/** The reason code of a refused Jarvis tool answer; anything else is not a code. */
export const JARVIS_REFUSAL_REASON = /"reason"\s*:\s*"([a-z_]{1,40})"/;
export const JARVIS_REFUSAL_OK = /"ok"\s*:\s*false/;
export const JARVIS_TOOL_PREFIX = 'mcp__jarvis__';

export interface RunRepository {
  get(id: string): Promise<Run | null>;
  save(run: Run): Promise<void>;
  /** A dispatcher run is `running` in this thread (decides `dispatcher_queued`, see `routeOwnerMessage`). */
  dispatcherBusy(threadId: string): Promise<boolean>;
  /** Every run whose status is `running`. */
  listRunning(): Promise<readonly Run[]>;
  /** Runs of one task, oldest first. */
  listByTask(taskId: string): Promise<readonly Run[]>;
  /** Runs of one session, oldest first. */
  listBySession(sessionId: string): Promise<readonly Run[]>;
  /** The most recently started run of a role, if any. */
  latestOfRole(role: Role): Promise<Run | null>;
  /** Run count and cost for every task that had a run. */
  totalsByTask(): Promise<ReadonlyMap<string, RunTotals>>;
  /**
   * Tokens of the runs started at or after `since`: input, output, cache writes and cache reads
   * together (usage today, LIM-04).
   */
  tokensSince(since: IsoTime): Promise<number>;
  /** The same cost split by role and task. */
  usageSince(since: IsoTime): Promise<UsageBreakdown>;
  /**
   * Runs started in the window, aggregated in the database by UTC day of `started_at`, session, task or
   * model (unnesting `model_usage`). Day rows are oldest first, the others most expensive first.
   */
  usageReport(window: UsageWindow, groupBy: UsageGroupBy): Promise<UsageAggregate>;
  /**
   * The distinct model ids runs recorded in `model_usage` (what the CLI resolved an alias to), the most
   * recently used first, at most `limit`.
   */
  recentModelIds(limit: number): Promise<readonly string[]>;
  /** The newest event of the run, if it produced any (stall detection, DSP-09). */
  lastEvent(runId: string): Promise<RunEvent | null>;
  /** The newest events of the run whose kind is one of `kinds`, newest first, at most `limit`. */
  lastEventsOfKinds(
    runId: string,
    kinds: readonly RunEvent['kind'][],
    limit: number,
  ): Promise<readonly RunEvent[]>;
  /** Events of the run with `seq` greater than `afterSeq` (all when omitted), in `seq` order. */
  events(runId: string, afterSeq?: number): Promise<readonly RunEvent[]>;
  /**
   * Per run, in `seq` order: the `tool_use` events of `RUN_STEP_TOOLS` and the `tool_result` events
   * that answer them, with `content` emptied (it can be huge). Runs without any are absent.
   */
  stepEvents(runIds: readonly string[]): Promise<ReadonlyMap<string, readonly RunEvent[]>>;
  /**
   * ADR-0034: per run and tool, the failed tool calls of `runIds`, aggregated in the database so no
   * result content is loaded. Pairs without an error or a refusal are absent.
   */
  toolFailures(runIds: readonly string[]): Promise<readonly ToolFailure[]>;
  /** Store an event under the run's next `seq` (0, 1, 2, ...) and return it. */
  appendEvent(runId: string, body: RunEventBody, at: IsoTime): Promise<RunEvent>;
}
