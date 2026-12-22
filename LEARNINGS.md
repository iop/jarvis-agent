# Workspace and local dev: engineering learnings

This file covers cross-module tooling, local dev and the agent workflow. Module lessons go in
`engine/LEARNINGS.md`, `web/LEARNINGS.md` and `shared/LEARNINGS.md`. Write entries with the
`engineering-insights` skill.

**While working:** append only. Read the file before writing. If the lesson is already here, extend that
entry instead of adding a second copy. If an entry turns out wrong, add a new entry that corrects it
rather than editing history.

**During a scheduled review** (quarterly, or when the file stops being useful):
- merge duplicates;
- delete entries about code that no longer exists;
- resolve contradictions explicitly.

## What Works

### 2026-12-04 — finding UI errors that only real server data triggers

Local data rarely hits the edge cases, so the local UI can look clean while the deployed one breaks. Two
read-only checks against the server (`JARVIS_API_URL` from `web/.env.remote`):
- GET every endpoint and every task, thread and session detail, then `safeParse` each body with the
  `@jarvis/shared` schema the web uses. Run the script from `engine/` with `corepack pnpm exec tsx`
  (`shared/` has no tsx). This shows the exact field that fails.
- Run `vite --mode remote --port 5181 --strictPort` next to the local stack and crawl the pages with
  Playwright, collecting `console.error`, `pageerror` and "Could not load" texts. React key warnings show up
  this way too.

Also, the local engine resumes unfinished tasks from the local DB as soon as it starts. To look at the UI
without running work, hold the task: `POST /api/tasks/<id>/hold` with `X-Jarvis-Owner: 1`.

### 2026-12-01 — the full local stack, end to end

- **Postgres:** `docker compose up -d postgres` brings up the `jarvis-postgres-1` container. Compose
  interpolates `POSTGRES_PASSWORD`, so export `~/.jarvis/.env` first. Otherwise it fails with "required
  variable POSTGRES_PASSWORD is missing".
- **Dev servers:** `corepack pnpm --parallel --filter @jarvis/engine --filter @jarvis/web dev` starts the
  engine on `127.0.0.1:4310` and vite on `127.0.0.1:5180`, which proxies `/api` to the engine.
- **Smoke task:** post to `POST /api/threads {"text": "..."}` against the default repo `~/projects/jarvis-sandbox`. That repo is local, has no remote and contains only a README. To approve the spec decision, call `POST /api/messages/<id>/answer {"decision":"approve"}`.
- **What it exercises:** context → spec → implement → checks → review, plus every token, cost, turns and
  session counter.
- **Expected stop:** the run stops at the PR, because `GITHUB_TOKEN` is empty locally.
- **UI check locally (2026-12-20):** the pinned Playwright MCP launches chromium 1252 and no other build;
  older ones in `~/Library/Caches/ms-playwright` do not count. Install it once with
  `npx playwright@1.65.0-alpha-2026-10-30 install chromium` (the version is `PLAYWRIGHT_BROWSER_VERSION` in
  `run-files.ts`). With it a static page was checked in 47 s: 3 scenarios, screenshots in the task's artifacts.

### 2026-12-01 — parallel implementers in one worktree need explicit file ownership

Two `implementer` subagents can work in the same worktree at the same time, as long as each prompt lists
the files it owns and names exactly one owner of `tokens.css` and `global.css`. Without that, they
overwrite each other's CSS. Commit after both finish, staging explicit paths.

## What Doesn't Work

### 2026-12-01 — `pnpm dev:remote` against an older server engine

`dev:remote` runs the local UI against the deployed engine. Once a branch changes a `shared/` contract
(for example new required `ThreadDto` fields), the web's Zod parse of `/api/threads` fails against the old
server, and the sidebar comes up empty. To test contract changes, run the local stack instead.

## Codebase Patterns

## Tool & Library Notes

### 2026-12-06 — `pnpm e2e` locally needs its own Postgres, and `06-graphite` has failing tests

`web/e2e/support/start-engine.ts` hard-codes `jarvis:jarvis@127.0.0.1:5433`, but the laptop's
`jarvis-postgres-1` on 5433 has the real password from `~/.jarvis/.env`, so the engine dies with
`password authentication failed`. Run a throwaway `postgres:18-alpine` (`POSTGRES_USER=jarvis`,
`POSTGRES_PASSWORD=jarvis`) on another port, point temporary copies of `start-engine.ts` and
`playwright.config.ts` at it, and delete them afterwards. Do not touch the real container.
There is no CI workflow that runs e2e (only `pages.yml`). On 2026-12-06 `06-graphite.spec.ts` failed 4 tests
on `main`'s code plus the spec-page change: "panel open, 375px" (no `Runs` heading) in both themes and the two
`Settled` group tests. I did not run a baseline, so treat them as unattributed until someone does.

### 2026-12-06 — corrects two 2026-12-01 notes: `pnpm` on PATH and the Playwright headless shell

- `pnpm` resolves (nvm) in a shell that inherited the user's profile, and is missing in a clean environment
  (`env -i`). `corepack pnpm ...` stays the safe form when `pnpm` is "command not found".
- Playwright's headless shell is installed on this laptop, so a plain `chromium.launch()` from `web/` works.
  `pnpm install` doesn't download it: on a fresh machine, or after a Playwright upgrade, run
  `corepack pnpm exec playwright install chromium` in `web/`, or fall back to `channel: 'chrome'`.

### 2026-12-01 — `pnpm` is not on PATH in non-interactive shells; use `corepack pnpm`

Agents' Bash shells don't load nvm's pnpm shim, so `pnpm ...` fails with "command not found". Use
`corepack pnpm ...` everywhere: tests, typecheck, lint and dev. Root scripts that call bare `pnpm`
internally, such as `pnpm dev`, also fail. Run their `--filter` commands directly instead.

### 2026-12-01 — Docker Desktop on this laptop needs an org sign-in

Until someone signs in, `docker ps` fails with "Sign in to continue using Docker Desktop. Membership in the
[…] organization is required". An agent can't do the sign-in. Ask the owner. Until then the `test:int`
suites and local Postgres are unavailable.

### 2026-12-01 — screenshots: system Chrome, script run from inside `web/`

Playwright's headless shell isn't installed, so use `chromium.launch({ channel: 'chrome' })`. The script
imports `@playwright/test`, which only resolves inside `web/`. Keep the script in the scratchpad, copy it
into `web/` for the run, then delete the copy. Native `<select>` dropdowns can't be captured, so read the
option texts from the DOM.

## Recurring Errors & Fixes

## Session Notes

### 2026-11-30/12-01 — Graphite UI redesign

Built slice by slice with implementer, test-writer and verifier agents, then reworked over three owner
review rounds:
1. canvas fidelity;
2. craft and spacing rhythm;
3. a lighter edge-to-edge layout with highlighted action cards.

The spec is `docs/specs/web-ui-graphite.md` (GR-1 to GR-27).

## Open Questions
