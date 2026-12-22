import { Fragment, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  formatModelId,
  type ChildRunStep,
  type RunDto,
  type RunStatus,
  type RunStep,
  type RunStepStatus,
} from '@jarvis/shared';
import { formatMessageTime } from '../chat/messages/messageTime';
import {
  describeTokens,
  elapsedMs,
  formatDuration,
  formatTokenCount,
  formatUsd,
  totalTokens,
} from './format';
import table from './Table.module.css';

const STATUS_LABEL: Record<RunStatus, string> = {
  running: 'running',
  completed: 'completed',
  failed: 'failed',
  stopped: 'stopped',
  limit_reached: 'limit reached',
  interrupted: 'interrupted',
};

const STEP_LABEL: Record<RunStepStatus, string> = {
  running: 'running',
  done: 'done',
  failed: 'failed',
  interrupted: 'interrupted',
};

const consoleHref = (run: RunDto, step?: string) =>
  `/sessions/${encodeURIComponent(run.sessionId)}?run=${encodeURIComponent(run.id)}` +
  (step === undefined ? '' : `&step=${encodeURIComponent(step)}`);

const count = (n: number) => n.toLocaleString('en-US');

/** The model that did most of the run's work (by cost, then tokens), if recorded. */
export function runModel(run: RunDto): string | null {
  const entries = Object.entries(run.modelUsage);
  const weight = (u: (typeof entries)[number][1]) => u.costUsd * 1e6 + u.input + u.output;
  const [main] = entries.sort((a, b) => weight(b[1]) - weight(a[1]));
  return main === undefined ? null : formatModelId(main[0]);
}

/** One row per agent: the worker by model, and every subagent type the task's runs called. */
interface AgentTotal {
  readonly key: string;
  readonly agent: string;
  readonly kind: 'run' | 'subagent';
  calls: number;
  tokens: number;
  /** Calls that reported tokens; a subagent on an older CLI does not. */
  measured: number;
  toolUses: number;
  durationMs: number;
  costUsd: number | null;
}

export function agentTotals(runs: readonly RunDto[], now: Date): AgentTotal[] {
  const totals = new Map<string, AgentTotal>();
  const add = (key: string, agent: string, kind: AgentTotal['kind']): AgentTotal => {
    const found = totals.get(key);
    if (found) return found;
    const fresh: AgentTotal = {
      key,
      agent,
      kind,
      calls: 0,
      tokens: 0,
      measured: 0,
      toolUses: 0,
      durationMs: 0,
      costUsd: kind === 'run' ? 0 : null,
    };
    totals.set(key, fresh);
    return fresh;
  };
  for (const run of runs) {
    const model = runModel(run);
    const row = add(
      `run:${run.role}:${model ?? ''}`,
      `${run.role}${model ? ` · ${model}` : ''}`,
      'run',
    );
    row.calls += 1;
    row.tokens += totalTokens(run.usage);
    row.measured += 1;
    row.durationMs += elapsedMs(run.startedAt, run.endedAt, now);
    row.costUsd = (row.costUsd ?? 0) + run.costUsd;
    for (const step of run.steps ?? []) {
      if (step.kind !== 'subagent') continue;
      const sub = add(`sub:${step.name}`, step.name, 'subagent');
      sub.calls += 1;
      if (step.tokens !== undefined) {
        sub.tokens += step.tokens;
        sub.measured += 1;
      }
      sub.toolUses += step.toolUses ?? 0;
      if (step.endedAt !== undefined || step.status === 'running') {
        sub.durationMs += elapsedMs(step.startedAt, step.endedAt ?? null, now);
      }
    }
  }
  return [...totals.values()].sort((a, b) =>
    a.kind === b.kind ? b.tokens - a.tokens : a.kind === 'run' ? -1 : 1,
  );
}

/** Totals per agent across the task, above the run-by-run table. */
export function AgentTotalsTable({ runs, now }: { runs: RunDto[]; now: Date }) {
  const rows = agentTotals(runs, now);
  if (rows.length === 0) return null;
  return (
    <div className={table.wrap}>
      <table className={table.table} aria-label="Tokens by agent">
        <thead>
          <tr>
            <th scope="col">Agent</th>
            <th scope="col" className={table.numeric}>
              Runs / calls
            </th>
            <th scope="col" className={table.numeric}>
              Tokens
            </th>
            <th scope="col" className={table.numeric}>
              Tool uses
            </th>
            <th scope="col" className={table.numeric}>
              Time
            </th>
            <th scope="col" className={table.numeric}>
              Notional $
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                {row.agent}
                {row.kind === 'subagent' ? <span className={table.muted}> · subagent</span> : null}
              </th>
              <td className={table.numeric}>{row.calls}</td>
              <td
                className={table.numeric}
                title={
                  row.measured < row.calls
                    ? `${row.calls - row.measured} of ${row.calls} calls did not report tokens`
                    : undefined
                }
              >
                {count(row.tokens)}
                {row.measured < row.calls ? '*' : ''}
              </td>
              <td className={table.numeric}>{row.kind === 'run' ? '—' : count(row.toolUses)}</td>
              <td className={table.numeric}>{formatDuration(row.durationMs)}</td>
              <td className={table.numeric}>
                {row.costUsd === null ? '—' : formatUsd(row.costUsd)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Every run of the task with its full token split, and under it each subagent and skill it called:
 * the subagent's own tokens (as the CLI reports them), tool calls and time. A row opens the run's
 * console; a subagent row opens it at that call.
 */
export function RunsTable({ runs, now }: { runs: RunDto[]; now: Date }) {
  const navigate = useNavigate();
  if (runs.length === 0) return <p className={table.muted}>No runs yet.</p>;
  const open = (href: string) => (event: { target: EventTarget }) => {
    if (!(event.target instanceof Element) || !event.target.closest('a')) void navigate(href);
  };
  return (
    <div className={table.wrap}>
      <table className={table.table} aria-label="Runs and tokens">
        <thead>
          <tr>
            <th scope="col">Run / subagent</th>
            <th scope="col">Stage</th>
            <th scope="col">Started</th>
            <th scope="col" className={table.numeric}>
              Duration
            </th>
            <th scope="col">Status</th>
            <th scope="col" className={table.numeric}>
              Input
            </th>
            <th scope="col" className={table.numeric}>
              Output
            </th>
            <th scope="col" className={table.numeric}>
              Cache write
            </th>
            <th scope="col" className={table.numeric}>
              Cache read
            </th>
            <th scope="col" className={table.numeric}>
              Total
            </th>
            <th scope="col" className={table.numeric}>
              Tools
            </th>
            <th scope="col" className={table.numeric}>
              Notional $
            </th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const model = runModel(run);
            return (
              <Fragment key={run.id}>
                <tr className={table.clickable} onClick={open(consoleHref(run))}>
                  <td className={table.name}>
                    <Link to={consoleHref(run)}>{run.role}</Link>
                    {model ? <span className={table.muted}> · {model}</span> : null}
                  </td>
                  <td>{run.stage ?? '—'}</td>
                  <td className={table.nowrap} title={formatMessageTime(run.startedAt, now).full}>
                    {formatMessageTime(run.startedAt, now).short}
                  </td>
                  <td className={table.numeric}>
                    {formatDuration(elapsedMs(run.startedAt, run.endedAt, now))}
                  </td>
                  <td>
                    {STATUS_LABEL[run.status]}
                    {run.status === 'limit_reached' ? (
                      <span className={table.muted}>
                        {' '}
                        ({run.turns}/{run.maxTurns} turns)
                      </span>
                    ) : null}
                  </td>
                  <td className={table.numeric}>{count(run.usage.input)}</td>
                  <td className={table.numeric}>{count(run.usage.output)}</td>
                  <td className={table.numeric}>{count(run.usage.cacheWrite)}</td>
                  <td className={table.numeric}>{count(run.usage.cacheRead)}</td>
                  <td className={table.numeric} title={describeTokens(run.usage)}>
                    {formatTokenCount(totalTokens(run.usage))}
                  </td>
                  <td className={table.numeric}>{run.turns} turns</td>
                  <td className={table.numeric}>{formatUsd(run.costUsd)}</td>
                </tr>
                {(run.steps ?? []).map((step) => (
                  <StepRows key={step.toolUseId} run={run} step={step} now={now} open={open} />
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function StepRows({
  run,
  step,
  now,
  open,
}: {
  run: RunDto;
  step: RunStep;
  now: Date;
  open: (href: string) => (event: { target: EventTarget }) => void;
}) {
  const href = consoleHref(run, step.toolUseId);
  return (
    <>
      <tr className={table.clickable} onClick={open(href)}>
        <StepCells step={step} now={now} depth={1} name={<Link to={href}>{step.name}</Link>} />
      </tr>
      {step.children.map((child) => (
        <tr key={child.toolUseId}>
          <StepCells step={child} now={now} depth={2} name={child.name} />
        </tr>
      ))}
    </>
  );
}

function StepCells({
  step,
  now,
  depth,
  name,
}: {
  step: ChildRunStep;
  now: Date;
  depth: 1 | 2;
  name: ReactNode;
}) {
  const timed = step.endedAt !== undefined || step.status === 'running';
  return (
    <>
      <td className={`${table.name} ${depth === 1 ? table.depth1 : table.depth2}`}>
        <span className={table.muted}>{depth === 1 ? '└ ' : '· '}</span>
        {name}
        <span className={table.muted}> · {step.kind}</span>
        {step.description ? <div className={table.muted}>{step.description}</div> : null}
      </td>
      <td />
      <td className={table.mono}>{formatMessageTime(step.startedAt).short}</td>
      <td className={table.numeric}>
        {timed ? formatDuration(elapsedMs(step.startedAt, step.endedAt ?? null, now)) : '—'}
      </td>
      <td>{STEP_LABEL[step.status]}</td>
      <td className={table.numeric} colSpan={4}>
        {step.tokens === undefined ? (
          <span className={table.muted}>{step.kind === 'subagent' ? 'not reported' : '—'}</span>
        ) : (
          <span className={table.muted}>own session, split not reported</span>
        )}
      </td>
      <td className={table.numeric}>{step.tokens === undefined ? '—' : count(step.tokens)}</td>
      <td className={table.numeric}>{step.toolUses === undefined ? '—' : count(step.toolUses)}</td>
      <td className={table.numeric}>—</td>
    </>
  );
}
