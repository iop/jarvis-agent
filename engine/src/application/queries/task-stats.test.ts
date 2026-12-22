import {
  TaskStatsErrorsSchema,
  TaskStatsQuestionsSchema,
  TaskStatsRoundsSchema,
  TaskStatsRunsSchema,
  TaskStatsSummarySchema,
  type RunStatsSection,
} from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../errors.js';
import { at, MARK, statsApp } from '../testing/run-stats-fixture.js';

type Fixture = Awaited<ReturnType<typeof statsApp>>;

/** AC4: Blocked 6 h then 3.5 h; AC5: an Implementing run of 76 turns and 8.0M cache reads. */
async function t29(f: Fixture) {
  const task = await f.target({ title: `Fix the gate ghp_${'a'.repeat(36)}` });
  f.move(task, 0.1, 'Intake', 'Context', 'worker_started');
  f.move(task, 1.1, 'Context', 'Blocked', 'ask_owner', {
    actor: 'agent',
    reason: 'Which CI check should be skipped?',
  });
  f.move(task, 7.1, 'Blocked', 'Context', 'owner_answered', { actor: 'owner' });
  f.move(task, 7.6, 'Context', 'Blocked', 'ask_owner', {
    actor: 'agent',
    reason: 'The same CI check fails again; skip it?',
  });
  f.move(task, 11.1, 'Blocked', 'Implementing', 'owner_answered', { actor: 'owner' });
  f.move(task, 13.1, 'Implementing', 'Verifying', 'checks_started');
  f.move(task, 13.3, 'Verifying', 'Done', 'ci_green_approved');
  f.run(task, 'r-ctx', 0.2, { turns: 20, costUsd: 1.5, usage: { cacheRead: 1_000_000 } });
  f.run(task, 'r-impl', 11.2, {
    sessionId: 's-2',
    turns: 76,
    costUsd: 7.9,
    usage: { input: 9120, output: 151_004, cacheRead: 8_000_000, cacheWrite: 402_117 },
  });
  return task;
}

describe('task_stats summary (ADR-0034)', () => {
  it('sums stage spans and names the longest stay with its cause (AC4)', async () => {
    const f = await statsApp();
    const task = await t29(f);

    const result = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );

    expect(result.stages.find((s) => s.stage === 'Blocked')).toEqual({
      stage: 'Blocked',
      hours: 9.5,
      stays: 2,
      open: false,
    });
    expect(result.longestStay).toEqual({
      stage: 'Blocked',
      hours: 6,
      enteredAt: at(1.1),
      cause: 'ask_owner',
      open: false,
    });
    expect(result.task).toMatchObject({ stage: 'Done', endedAt: at(13.3), wallHours: 13.3 });
    expect(result.stages.map((s) => s.stage)).not.toContain('Done');
    expect(result.task.title).toBe('Fix the gate [masked]');
  });

  it('counts runs per phase and in total (AC5)', async () => {
    const f = await statsApp();
    const task = await t29(f);

    const result = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );

    expect(result.runs.byPhase).toEqual([
      {
        phase: 'Context',
        runs: 1,
        turns: 20,
        costUsd: 1.5,
        tokens: { input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 0 },
      },
      {
        phase: 'Implementing',
        runs: 1,
        turns: 76,
        costUsd: 7.9,
        tokens: { input: 9120, output: 151_004, cacheRead: 8_000_000, cacheWrite: 402_117 },
      },
    ]);
    expect(result.runs).toMatchObject({
      runs: 2,
      sessions: 2,
      turns: 96,
      costUsd: 9.4,
      tokens: { input: 9120, output: 151_004, cacheRead: 9_000_000, cacheWrite: 402_117 },
      models: ['claude-opus-5-5'],
      stopReasons: { success: 2 },
    });
    expect(result.questions).toMatchObject({
      count: 2,
      blockedStays: 2,
      answered: 2,
      waitHours: 9.5,
    });
    expect(JSON.stringify(result)).not.toContain('"items"');
  });

  it('counts an open stay until now and marks it open', async () => {
    const f = await statsApp();
    const task = await f.target({ startedAt: '2026-12-21T07:00:00.000Z' });
    f.move(task, 0, 'Intake', 'Context', 'worker_started');
    f.move(task, 0.5, 'Context', 'Blocked', 'ask_owner', { actor: 'agent', reason: 'Which repo?' });

    const result = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );

    expect(result.longestStay).toMatchObject({ stage: 'Blocked', hours: 1.5, open: true });
    expect(result.task).toMatchObject({ endedAt: null, wallHours: 2 });
    expect(result.questions).toMatchObject({ count: 1, answered: 0 });
  });
});

describe('task_stats retried Failed (ADR-0034)', () => {
  it('counts a Failed stay the owner retried and only stops the clock at the last stage', async () => {
    const f = await statsApp();
    const task = await f.target();
    f.move(task, 0.1, 'Intake', 'Implementing', 'worker_started');
    f.move(task, 5, 'Implementing', 'Failed', 'checks_exhausted', { reason: 'Checks stayed red' });
    f.move(task, 29, 'Failed', 'Implementing', 'owner_retry', { actor: 'owner' });
    f.move(task, 31, 'Implementing', 'Done', 'ci_green_approved');

    const result = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );

    expect(result.stages.find((s) => s.stage === 'Failed')).toEqual({
      stage: 'Failed',
      hours: 24,
      stays: 1,
      open: false,
    });
    expect(result.longestStay).toMatchObject({
      stage: 'Failed',
      hours: 24,
      cause: 'checks_exhausted',
    });
    expect(result.task).toMatchObject({ stage: 'Done', endedAt: at(31), wallHours: 31 });
  });
});

describe('task_stats sections (ADR-0034)', () => {
  it('lists the questions with their texts and waits (AC6)', async () => {
    const f = await statsApp();
    const task = await f.target();
    f.move(task, 0.1, 'Intake', 'Context', 'worker_started');
    for (const [i, start] of [1, 3, 6].entries()) {
      f.move(task, start, 'Context', 'Blocked', 'ask_owner', {
        actor: 'agent',
        reason: `CI check "e2e" red again, attempt ${i + 1}?`,
      });
      f.move(task, start + 1, 'Blocked', 'Context', 'owner_answered', { actor: 'owner' });
    }
    f.permission(task, 'p-1', 2.5, 'deny', 0.25);

    const summary = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );
    const section = TaskStatsQuestionsSchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), {
        task: task.id,
        section: 'questions',
      }),
    );

    expect(summary.questions).toMatchObject({ count: 3, permissionCards: 1 });
    expect(section.blocked.items.map((q) => [q.question, q.waitHours, q.answered])).toEqual([
      ['CI check "e2e" red again, attempt 1?', 1, true],
      ['CI check "e2e" red again, attempt 2?', 1, true],
      ['CI check "e2e" red again, attempt 3?', 1, true],
    ]);
    expect(section.permissions.items).toEqual([
      { at: at(2.5), tool: 'Bash', outcome: 'deny', waitHours: 0.3 },
    ]);
  });

  it('lists gate attempts, CI results and fix rounds in time order (AC7)', async () => {
    const f = await statsApp();
    const task = await f.target();
    const red = (attempt: number) => ({
      attempt,
      max: 3,
      headSha: 'abc',
      results: [
        { command: 'pnpm test', exitCode: 1 },
        { command: 'pnpm lint', exitCode: 0 },
      ],
    });
    f.note(task, 1, 'checks_started', { attempt: 1 });
    f.note(task, 1.1, 'checks_failed', red(1));
    f.note(task, 2, 'checks_started', { attempt: 2 });
    f.note(task, 2.1, 'checks_failed', red(2));
    f.note(task, 3, 'ci_completed', { headSha: 'old', conclusion: 'failure' });
    f.note(task, 4, 'ci_completed', {
      headSha: 'def',
      conclusion: 'failure',
      failedChecks: ['unit'],
    });
    f.note(task, 4, 'ci_fix_round', { round: 1, max: 3, headSha: 'def' });
    f.note(task, 4, 'worker_input', { messageId: 'm-1', source: ['ci_failed'] });

    const section = TaskStatsRoundsSchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), {
        task: task.id,
        section: 'rounds',
      }),
    );

    expect(section.events.items).toEqual([
      { at: at(1), type: 'checks_started', attempt: 1 },
      { at: at(1.1), type: 'checks_failed', attempt: 1, max: 3, commands: ['pnpm test'] },
      { at: at(2), type: 'checks_started', attempt: 2 },
      { at: at(2.1), type: 'checks_failed', attempt: 2, max: 3, commands: ['pnpm test'] },
      { at: at(3), type: 'ci_completed', conclusion: 'failure', failedChecks: null },
      { at: at(4), type: 'ci_completed', conclusion: 'failure', failedChecks: ['unit'] },
      { at: at(4), type: 'ci_fix_round', round: 1, max: 3 },
      { at: at(4), type: 'worker_input', cause: 'ci_failed' },
    ]);
  });

  it('counts tool errors, denials and Jarvis refusals by tool, without any content (AC9)', async () => {
    const f = await statsApp();
    const task = await f.target();
    f.move(task, 0.1, 'Intake', 'Context', 'worker_started');
    f.run(task, 'r-1', 0.2, { stopReason: 'max_turns', error: `hit max turns ${'d4'.repeat(25)}` });
    const use = (id: string, name: string) =>
      ({ kind: 'tool_use', payload: { toolUseId: id, name, input: { command: MARK } } }) as const;
    const result = (id: string, content: string, isError: boolean) =>
      ({ kind: 'tool_result', payload: { toolUseId: id, content, isError } }) as const;
    f.events('r-1', [
      use('b1', 'Bash'),
      result('b1', `${MARK} exit 1`, true),
      use('b2', 'Bash'),
      result('b2', `${MARK} exit 2`, true),
      use('j1', 'mcp__jarvis__open_pr'),
      result('j1', `{"ok":false,"reason":"checks_failed","tail":"${MARK}"}`, false),
    ]);
    f.permission(task, 'p-1', 1, 'deny');
    f.permission(task, 'p-2', 2, 'timeout');
    f.note(task, 3, 'run_stalled');

    const summary = TaskStatsSummarySchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: task.id }),
    );
    const section = TaskStatsErrorsSchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), {
        task: task.id,
        section: 'errors',
      }),
    );

    expect(summary.errors).toEqual({
      runsNotSuccess: 1,
      toolErrors: 2,
      permissionDenied: 1,
      permissionTimedOut: 1,
      jarvisRefusals: 1,
      journalErrors: 1,
    });
    expect(section.tools).toEqual([
      { tool: 'Bash', errors: 2, permissionDenied: 1, permissionTimedOut: 1 },
    ]);
    expect(section.jarvisRefusals).toEqual([
      { tool: 'mcp__jarvis__open_pr', reason: 'checks_failed', count: 1 },
    ]);
    expect(section.runs.items).toEqual([
      {
        id: 'r-1',
        phase: 'Context',
        status: 'failed',
        stopReason: 'max_turns',
        error: 'hit max turns [masked]',
      },
    ]);
    expect(section.journal).toEqual({ run_stalled: 1 });
    expect(JSON.stringify(section)).not.toContain(MARK);
  });

  it('caps a section at 50 items and counts the rest (AC14)', async () => {
    const f = await statsApp();
    const task = await f.target();
    for (let i = 0; i < 60; i += 1) f.run(task, `r-${String(i).padStart(2, '0')}`, i / 10);

    const section = TaskStatsRunsSchema.parse(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), {
        task: task.id,
        section: 'runs',
      }),
    );

    expect(section.runs.items).toHaveLength(50);
    expect(section.runs.omitted).toBe(10);
    expect(section.runs.items[0]).toMatchObject({ minutes: 30, turns: 10, costUsd: 1 });
  });
});

describe('task_stats safety (ADR-0034)', () => {
  it('never returns owner messages, owner reasons, permission inputs or tool payloads (AC12) and writes nothing (AC15)', async () => {
    const f = await statsApp();
    const task = await t29(f);
    f.move(task, 13.4, 'Done', 'Context', 'spec_changes_requested', {
      actor: 'owner',
      reason: `please change ${MARK}`,
    });
    const card = [...f.app.db.tables.messages.values()][0];
    if (card === undefined) throw new Error('no message to copy');
    f.app.db.tables.messages.set('m-owner', {
      ...card,
      id: 'm-owner',
      taskId: task.id,
      kind: 'owner',
      body: { text: `answer ${MARK}` },
      answer: { text: MARK },
    });
    f.permission(task, 'p-1', 1, 'allow');
    f.events('r-impl', [
      { kind: 'tool_use', payload: { toolUseId: 'x', name: 'Bash', input: { c: MARK } } },
      { kind: 'tool_result', payload: { toolUseId: 'x', content: MARK, isError: true } },
      { kind: 'text', payload: { text: MARK } },
    ]);
    const before = JSON.stringify({
      journal: f.app.db.tables.journal.length,
      runs: f.app.db.tables.runs.size,
      messages: f.app.db.tables.messages.size,
      permissions: f.app.db.tables.permissions.size,
    });

    const sections: (RunStatsSection | undefined)[] = [
      undefined,
      'runs',
      'questions',
      'rounds',
      'errors',
    ];
    for (const section of sections) {
      const result = await f.app.taskStats.execute(f.app.identity.worker(f.research), {
        task: task.id,
        ...(section === undefined ? {} : { section }),
      });
      expect(JSON.stringify(result), section ?? 'summary').not.toContain(MARK);
    }

    expect(
      JSON.stringify({
        journal: f.app.db.tables.journal.length,
        runs: f.app.db.tables.runs.size,
        messages: f.app.db.tables.messages.size,
        permissions: f.app.db.tables.permissions.size,
      }),
    ).toBe(before);
  });

  it('refuses a build or ui_check worker with wrong_kind and the dispatcher outright (AC2)', async () => {
    const f = await statsApp();
    const task = await t29(f);
    const { task: build } = await f.app.seed.task({ stage: 'Implementing' });
    const { task: check } = await f.app.seed.task({
      kind: 'ui_check',
      stage: 'Reviewing',
      pr: { number: 7, url: 'https://github.com/o/r/pull/7' },
    });
    expect(
      await f.app.taskStats.execute(f.app.identity.worker(check), { task: task.id }),
    ).toMatchObject({ ok: false, reason: 'wrong_kind' });

    expect(
      await f.app.taskStats.execute(f.app.identity.worker(build), { task: task.id }),
    ).toMatchObject({ ok: false, reason: 'wrong_kind' });
    await expect(
      f.app.taskStats.execute(f.app.identity.dispatcher(f.research.threadId), { task: task.id }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('answers unknown_task for a task that does not exist (AC16)', async () => {
    const f = await statsApp();

    expect(
      await f.app.taskStats.execute(f.app.identity.worker(f.research), { task: 'T-999' }),
    ).toMatchObject({ ok: false, reason: 'unknown_task' });
  });
});
