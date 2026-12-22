import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { RunStep } from '@jarvis/shared';
import { run } from './fixtures';
import { AgentTotalsTable, RunsTable, agentTotals } from './RunsTable';

const now = new Date('2026-12-03T12:00:00.000Z');
const step = (patch: Partial<RunStep>): RunStep => ({
  toolUseId: 'tu-1',
  kind: 'subagent',
  name: 'implementer',
  startedAt: '2026-12-03T10:00:00.000Z',
  endedAt: '2026-12-03T10:05:00.000Z',
  status: 'done',
  children: [],
  ...patch,
});

const runs = [
  run({
    id: 'run-1',
    sessionId: 'ses-1',
    usage: { input: 10, output: 20, cacheWrite: 30, cacheRead: 40 },
    steps: [
      step({ toolUseId: 'tu-1', description: 'L1 lane', tokens: 67_000, toolUses: 12 }),
      step({ toolUseId: 'tu-2', name: 'reviewer', tokens: 30_000, toolUses: 5 }),
      step({ toolUseId: 'tu-3', tokens: 3_000, toolUses: 1 }),
    ],
  }),
];

describe('agentTotals', () => {
  it('sums the worker runs and each subagent type across the task', () => {
    const totals = agentTotals(runs, now);
    const implementer = totals.find((t) => t.agent === 'implementer');
    expect(implementer).toMatchObject({
      calls: 2,
      tokens: 70_000,
      toolUses: 13,
      durationMs: 600_000,
    });
    expect(totals.find((t) => t.agent === 'reviewer')).toMatchObject({ calls: 1, tokens: 30_000 });
    expect(totals[0]).toMatchObject({ kind: 'run', calls: 1, tokens: 100 });
  });
});

describe('RunsTable', () => {
  it('lists each subagent under its run with its tokens and a link to that call', () => {
    render(
      <MemoryRouter>
        <AgentTotalsTable runs={runs} now={now} />
        <RunsTable runs={runs} now={now} />
      </MemoryRouter>,
    );
    const table = screen.getByRole('table', { name: 'Runs and tokens' });
    expect(within(table).getByText('67,000')).toBeInTheDocument();
    expect(within(table).getByText('L1 lane')).toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: 'implementer' })[0]).toHaveAttribute(
      'href',
      '/sessions/ses-1?run=run-1&step=tu-1',
    );
    const byAgent = screen.getByRole('table', { name: 'Tokens by agent' });
    expect(within(byAgent).getByText('70,000')).toBeInTheDocument();
  });
});
