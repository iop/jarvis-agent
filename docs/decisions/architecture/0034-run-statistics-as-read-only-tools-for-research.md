---
status: accepted
date: 2026-12-21
decision-makers: ['owner'] # owner: asked for a read-only way for the agent to read its own run statistics, no arbitrary SQL, compact answers, nothing project-specific (2026-12-20); approved the T-32 spec; drafted by Claude
scope:
  [
    'shared/src/{mcp,run-stats}.ts',
    'engine/src/application/queries/{get-task-stats,get-period-stats,run-stats-*}.ts',
    'engine/src/application/ports/{run,permission}-repository.ts',
    'engine/src/infrastructure/db/{run,permission}-repository.ts',
    'engine/src/infrastructure/claude/run-args.ts',
    'engine/src/presentation/{mcp/server.ts,http/routes/agent-tools.ts}',
    'engine/src/application/code-host/handle-code-host-change.ts',
    'agent/prompts/worker.research.md',
  ]
supersedes: []
superseded-by: []
amends: ['0020']
---

# ADR-0034: Run statistics are two read-only Jarvis tools for research workers

## Context and Problem Statement

Jarvis records every run (tokens, cost, turns, models, stop reason), every stage change with its
cause, every question, check attempt, CI result and tool call in Postgres. No agent can read any of
it. A retro task (T-31) therefore worked from the code and `LEARNINGS.md`, and every real number had
to be pulled from the database by hand. A research worker needs to answer, on real data: how long a
task stood in each stage, how many questions it asked and whether they repeated, what each run and
phase cost, how many fix rounds and re-checks it took and why, which errors and refusals happened,
and how all tasks of a period compare.

ADR-0020 (proposed, not built) said a retro gets its data as a precomputed file and "no new MCP query
tools, no DB access from the agent". This ADR amends that line for research workers.

## Decision Drivers

- Read-only; no arbitrary SQL from the agent.
- The engine does the arithmetic (sums, medians, spans); the model interprets.
- Nothing about a target repository: the tools read Jarvis's own tables (ADR-0026).
- No secrets, tokens or owner message content in an answer.
- Compact: a summary by default, details on request, so the agent's context stays small.
- Use the existing layers and the existing tool path (ADR-0002, ADR-0004).

## Considered Options

1. **Two Jarvis MCP tools, `task_stats` and `period_stats`** (chosen).
2. An HTTP endpoint that returns a ready report.
3. A summary file written into the task's artifacts (ADR-0020's `retro-input.md`).
4. A read-only database role or SQL view for the agent.

## Decision Outcome

Chosen option 1.

- `task_stats({task, section?})` — without `section`, a fixed-size summary of one task: time per
  stage, longest stay with its cause, run totals with a `byPhase` split, question, round and error
  counts. `section` is one of `runs`, `questions`, `rounds`, `errors` and lists details, at most 50
  items plus `omitted`.
- `period_stats({from?, to?, kind?, top?})` — the tasks started in `[from, to)` (default 30 days,
  at most 366): counts, medians, top lists, Blocked and Failed causes, stop reasons, tool failures.
- Both are in `toolsByRole.worker`, but only a worker whose own task has kind `research` may call them:
  any other caller gets `{ok: false, reason: "wrong_kind"}` and reads nothing. `build` and `ui_check`
  worker runs do not see them (`--disallowedTools`), so their prompts carry no extra descriptions.
- A run's **phase** is the task's stage when the run started; a run is not split across stages
  (cost inside one run is not recorded per stage).
- Two queries in `application/queries` compute everything through repository ports. The only new
  port methods are `RunRepository.toolFailures(runIds)` — counts of failed tool results per run and
  tool, and the `reason` code of a refused Jarvis tool, aggregated in SQL so result content is never
  loaded — and `PermissionRepository.listByTask(taskId)`.
- Owner messages, answers, tool inputs, tool result contents and permission inputs are never loaded
  into an answer. The free text that is returned (task title, question, run error, Failed reason) is
  shortened and passed through a secret mask.
- The PR watcher now stores `failedChecks` (the failed check names, at most 20) on a red
  `ci_completed` journal row; older rows show `null`.

### Why not the others

- **HTTP endpoint with a ready report**: the agent cannot reach the owner API (ADR-0028), and opening
  it would cross that boundary; a fixed report also cannot drill down on request.
- **Summary file in artifacts**: needs a scheduler, goes stale, exists per task so a period question
  needs every file, and has no "details on request".
- **Read-only SQL role or view**: arbitrary SQL is ruled out; it bypasses the layers and the masking.

### Consequences

- Good: a retro reads real numbers itself; the arithmetic is tested code; build runs are unchanged.
- Good: no migration — `failedChecks` lives in the existing `task_events.data`.
- Bad: two more tool descriptions in every research worker prompt.
- Bad: a question text the agent wrote is returned (shortened, masked); masking is heuristic, so the
  main guard is that owner content and tool payloads are never loaded.
- Neutral: `period_stats` filters tasks in memory (`shortcut`, fine for hundreds of tasks).

## Confirmation

`shared/src/mcp.test.ts` (inputs, role), `engine/src/application/queries/task-stats.test.ts` and
`period-stats.test.ts` (numbers, guard, caps, no owner content), `run-args.test.ts` (hidden from build
and ui_check), `repositories.contract.int.test.ts` (`toolFailures` returns codes, never content).
