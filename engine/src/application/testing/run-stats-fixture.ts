import type { RunEvent, StopReason, TaskStage, TokenUsage } from '@jarvis/shared';
import {
  EMPTY_USAGE,
  requestPermission,
  type PermissionStatus,
  type Run,
  type Task,
  type TaskEvent,
} from '../../domain/index.js';
import { buildTestApp, type TestApp } from './build-test-app.js';

/** A marker the run statistics must never return (owner content and tool payloads, ADR-0034). */
export const MARK = 'OWNER-MARK-7f3';

export const T0 = '2026-12-18T09:00:00.000Z';
export const at = (hours: number): string =>
  new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

/** A test app with a research task (the caller) and helpers to write facts of other tasks. */
export async function statsApp(): Promise<{
  app: TestApp;
  research: Task;
  /** A task whose journal holds only what the test writes, started at `startedAt` (default T0). */
  target(options?: { kind?: Task['kind']; startedAt?: string; title?: string }): Promise<Task>;
  move(
    task: Task,
    hours: number,
    from: TaskStage,
    to: TaskStage,
    cause: string,
    extra?: Partial<StageExtra>,
  ): void;
  note(task: Task, hours: number, type: string, data?: Record<string, unknown>): void;
  run(task: Task, id: string, hours: number, patch?: Partial<RunPatch>): Run;
  events(runId: string, events: readonly Omit<RunEvent, 'seq' | 'runId' | 'at'>[]): void;
  permission(
    task: Task,
    id: string,
    hours: number,
    status: PermissionStatus,
    decidedAfterHours?: number,
  ): void;
}> {
  const app = buildTestApp();
  app.clock.advanceMinutes(
    Math.round((Date.parse('2026-12-21T09:00:00.000Z') - Date.parse(app.clock.now())) / 60_000),
  );
  const { task: research } = await app.seed.task({ kind: 'research', stage: 'Context' });

  const target: Awaited<ReturnType<typeof statsApp>>['target'] = async (options = {}) => {
    const { task } = await app.seed.task({
      stage: 'Context',
      ...(options.kind === undefined ? {} : { kind: options.kind }),
    });
    app.db.tables.journal = app.db.tables.journal.filter((e) => e.taskId !== task.id);
    const fixed: Task = {
      ...task,
      stage: 'Intake',
      startedAt: options.startedAt ?? T0,
      title: options.title ?? task.title,
    };
    app.db.tables.tasks.set(task.id, fixed);
    return fixed;
  };

  const startOf = (task: Task): number =>
    Date.parse(app.db.tables.tasks.get(task.id)?.startedAt ?? T0);
  const time = (task: Task, hours: number): string =>
    new Date(startOf(task) + hours * 3_600_000).toISOString();

  const move: Awaited<ReturnType<typeof statsApp>>['move'] = (
    task,
    hours,
    from,
    to,
    cause,
    extra = {},
  ) => {
    const event: TaskEvent = {
      taskId: task.id,
      type: 'stage_changed',
      at: time(task, hours),
      actor: extra.actor ?? 'system',
      data: { from, to, cause, reason: extra.reason ?? null },
    };
    app.db.tables.journal.push(event);
    const current = app.db.tables.tasks.get(task.id);
    if (current !== undefined) app.db.tables.tasks.set(task.id, { ...current, stage: to });
  };

  const note: Awaited<ReturnType<typeof statsApp>>['note'] = (task, hours, type, data = {}) => {
    app.db.tables.journal.push({
      taskId: task.id,
      type,
      at: time(task, hours),
      actor: 'system',
      data,
    });
  };

  const run: Awaited<ReturnType<typeof statsApp>>['run'] = (task, id, hours, patch = {}) => {
    const startedAt = time(task, hours);
    const row: Run = {
      id,
      sessionId: patch.sessionId ?? 's-1',
      role: 'worker',
      threadId: task.threadId,
      taskId: task.id,
      status:
        patch.stopReason === 'success' || patch.stopReason === undefined ? 'success' : 'failed',
      startedAt,
      finishedAt: new Date(Date.parse(startedAt) + (patch.minutes ?? 30) * 60_000).toISOString(),
      costUsd: patch.costUsd ?? 1,
      turns: patch.turns ?? 10,
      usage: { ...EMPTY_USAGE, ...patch.usage },
      stopReason: patch.stopReason ?? 'success',
      modelUsage: {
        [patch.model ?? 'claude-opus-5-5']: { ...EMPTY_USAGE, costUsd: patch.costUsd ?? 1 },
      },
      exitCode: 0,
      error: patch.error ?? null,
    } as Run;
    app.db.tables.runs.set(id, row);
    return row;
  };

  const events: Awaited<ReturnType<typeof statsApp>>['events'] = (runId, list) => {
    app.db.tables.runEvents.set(
      runId,
      list.map((e, seq) => ({ ...e, seq, runId, at: T0 }) as RunEvent),
    );
  };

  const permission: Awaited<ReturnType<typeof statsApp>>['permission'] = (
    task,
    id,
    hours,
    status,
    decidedAfterHours = 0.2,
  ) => {
    const request = requestPermission({
      id,
      runId: 'r-perm',
      threadId: task.threadId,
      taskId: task.id,
      tool: 'Bash',
      description: `run ${MARK}`,
      input: { command: `echo ${MARK}` },
      at: time(task, hours),
      timeoutMinutes: 600,
    });
    app.db.tables.permissions.set(id, {
      ...request,
      status,
      decidedAt: status === 'pending' ? null : time(task, hours + decidedAfterHours),
    });
  };

  return { app, research, target, move, note, run, events, permission };
}

interface StageExtra {
  readonly actor: TaskEvent['actor'];
  readonly reason: string | null;
}

interface RunPatch {
  readonly sessionId: string;
  readonly minutes: number;
  readonly costUsd: number;
  readonly turns: number;
  readonly usage: Partial<TokenUsage>;
  readonly stopReason: StopReason;
  readonly model: string;
  readonly error: string;
}
