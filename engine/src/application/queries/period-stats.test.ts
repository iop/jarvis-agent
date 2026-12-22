import { PeriodStatsSchema } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { MARK, statsApp } from '../testing/run-stats-fixture.js';
import { median } from './get-period-stats.js';

type Fixture = Awaited<ReturnType<typeof statsApp>>;

/** Three build tasks in the last 30 days, one old one, one ui_check and one cancelled by the owner. */
async function period(f: Fixture) {
  const a = await f.target({ startedAt: '2026-12-18T09:00:00.000Z' });
  f.move(a, 0.1, 'Intake', 'Context', 'worker_started');
  f.move(a, 1.1, 'Context', 'Blocked', 'ask_owner', { actor: 'agent', reason: 'Skip e2e?' });
  f.move(a, 7.1, 'Blocked', 'Context', 'owner_answered', { actor: 'owner' });
  f.move(a, 7.6, 'Context', 'Blocked', 'ask_owner', { actor: 'agent', reason: 'Skip e2e again?' });
  f.move(a, 11.1, 'Blocked', 'Implementing', 'owner_answered', { actor: 'owner' });
  f.move(a, 13.3, 'Implementing', 'Done', 'ci_green_approved');
  f.run(a, 'a-1', 0.2, { costUsd: 1.5, turns: 20 });
  f.run(a, 'a-2', 11.2, { costUsd: 7.9, turns: 76 });

  const b = await f.target({ startedAt: '2026-12-19T09:00:00.000Z' });
  f.move(b, 0.1, 'Intake', 'Context', 'worker_started');
  f.move(b, 1, 'Context', 'Blocked', 'rounds_exhausted', { reason: 'Review rounds used up' });
  f.move(b, 3, 'Blocked', 'Implementing', 'owner_answered', { actor: 'owner' });
  f.move(b, 5.3, 'Implementing', 'Failed', 'checks_exhausted', {
    reason: `Checks stayed red after 3 attempts ghp_${'z'.repeat(36)}`,
  });
  f.run(b, 'b-1', 3.1, { costUsd: 3, turns: 30, stopReason: 'max_turns' });
  f.events('b-1', [
    { kind: 'tool_use', payload: { toolUseId: 'x', name: 'Bash', input: { c: MARK } } },
    { kind: 'tool_result', payload: { toolUseId: 'x', content: MARK, isError: true } },
  ]);

  const c = await f.target({ startedAt: '2026-12-20T01:00:00.000Z' });
  f.move(c, 0.1, 'Intake', 'Implementing', 'worker_started');
  f.run(c, 'c-1', 0.2, { costUsd: 1, turns: 5 });

  const old = await f.target({ startedAt: '2026-10-01T09:00:00.000Z' });
  f.run(old, 'old-1', 0.1, { costUsd: 50 });

  const check = await f.target({ kind: 'ui_check', startedAt: '2026-12-20T09:00:00.000Z' });
  f.move(check, 1, 'Intake', 'Cancelled', 'owner_cancelled', {
    actor: 'owner',
    reason: `stop ${MARK}`,
  });
  return { a, b, c };
}

describe('period_stats (ADR-0034)', () => {
  it('computes counts, medians, top lists and causes over the window (AC10)', async () => {
    const f = await statsApp();
    const { a, b, c } = await period(f);

    const result = PeriodStatsSchema.parse(
      await f.app.periodStats.execute(f.app.identity.worker(f.research), { kind: 'build' }),
    );

    expect(result.from).toBe('2026-11-21T09:00:00.000Z');
    expect(result.to).toBe('2026-12-21T09:00:00.000Z');
    expect(result.tasks).toEqual({
      count: 3,
      byKind: { build: 3 },
      byEnd: { Done: 1, Failed: 1, open: 1 },
    });
    expect(result.medians).toEqual({
      costUsd: 3,
      runs: 1,
      turns: 30,
      wallHoursClosed: 9.3,
      blockedHours: 2,
      questions: 0,
    });
    expect(result.top.costly.map((t) => [t.id, t.costUsd, t.runs])).toEqual([
      [a.id, 9.4, 2],
      [b.id, 3, 1],
      [c.id, 1, 1],
    ]);
    expect(result.top.longest).toEqual([
      { id: c.id, wallHours: 32, open: true },
      { id: a.id, wallHours: 13.3, open: false },
      { id: b.id, wallHours: 5.3, open: false },
    ]);
    expect(result.top.blocked).toEqual([
      { id: a.id, blockedHours: 9.5, stays: 2 },
      { id: b.id, blockedHours: 2, stays: 1 },
    ]);
    expect(result.blockedCauses).toEqual([
      { cause: 'ask_owner', count: 2, hours: 9.5 },
      { cause: 'rounds_exhausted', count: 1, hours: 2 },
    ]);
    expect(result.failedCauses).toEqual([
      {
        cause: 'checks_exhausted',
        count: 1,
        reasons: ['Checks stayed red after 3 attempts [masked]'],
      },
    ]);
    expect(result.stopReasons).toEqual({ success: 3, max_turns: 1 });
    expect(result.toolFailures).toEqual([{ tool: 'Bash', errors: 1, refusals: 0 }]);
  });

  it('includes every kind without a filter and limits the top lists to `top`', async () => {
    const f = await statsApp();
    await period(f);

    const result = PeriodStatsSchema.parse(
      await f.app.periodStats.execute(f.app.identity.worker(f.research), { top: 1 }),
    );

    // The caller started at `to` itself, so the half-open window leaves it out.
    expect(result.tasks.byKind).toEqual({ build: 3, ui_check: 1 });
    expect(result.tasks.byEnd).toMatchObject({ Cancelled: 1 });
    expect(result.top.costly).toHaveLength(1);
    expect(result.top.longest).toHaveLength(1);
  });

  it('takes an explicit window by date', async () => {
    const f = await statsApp();
    const { a } = await period(f);

    const result = PeriodStatsSchema.parse(
      await f.app.periodStats.execute(f.app.identity.worker(f.research), {
        from: '2026-12-18',
        to: '2026-12-19',
      }),
    );

    expect(result.tasks.count).toBe(1);
    expect(result.top.costly[0]?.id).toBe(a.id);
  });

  it.each([
    [{ from: '2026-12-20', to: '2026-12-10' }],
    [{ from: '2025-01-01', to: '2026-12-01' }],
    [{ from: 'not a date' }],
  ])('refuses the window %o (AC11)', async (input) => {
    const f = await statsApp();

    expect(await f.app.periodStats.execute(f.app.identity.worker(f.research), input)).toMatchObject(
      { ok: false, reason: 'invalid_window' },
    );
  });

  it('returns no owner content or tool payload (AC12), writes nothing (AC15) and refuses a build worker (AC2)', async () => {
    const f = await statsApp();
    const { c } = await period(f);
    f.permission(c, 'p-1', 1, 'deny');
    const size = () => [
      f.app.db.tables.journal.length,
      f.app.db.tables.runs.size,
      f.app.db.tables.messages.size,
    ];
    const before = size();

    const result = await f.app.periodStats.execute(f.app.identity.worker(f.research), {});

    expect(JSON.stringify(result)).not.toContain(MARK);
    expect(size()).toEqual(before);
    const { task: build } = await f.app.seed.task({ stage: 'Implementing' });
    expect(await f.app.periodStats.execute(f.app.identity.worker(build), {})).toMatchObject({
      ok: false,
      reason: 'wrong_kind',
    });
    // The caller is checked before the window: a bad window still says wrong_kind.
    expect(
      await f.app.periodStats.execute(f.app.identity.worker(build), {
        from: '2026-12-20',
        to: '2026-12-10',
      }),
    ).toMatchObject({ ok: false, reason: 'wrong_kind' });
  });
});

describe('median', () => {
  it('takes the middle value or the mean of the two middle ones', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
