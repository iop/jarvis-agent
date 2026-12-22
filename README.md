![Jarvis: your personal AI development agent. A task in chat becomes context, a spec you approve, a plan, code, checks, a review and a draft pull request, then CI follow-up.](docs/images/banner.svg)

<h1 align="center">Jarvis</h1>

<p align="center">
  <b>A self-hosted AI development agent that runs on your Claude Code subscription.</b><br>
  You write the task and approve the spec. Jarvis delivers a tested draft pull request,<br>
  then keeps fixing it until CI is green and the review comments are answered.
</p>

<p align="center">
  <a href="https://burnjohn.github.io/jarvis-agent/docs/"><img alt="Docs" src="https://img.shields.io/badge/docs-site-6366f1"></a>
  <a href="https://burnjohn.github.io/jarvis-agent/en/"><img alt="Slides" src="https://img.shields.io/badge/slides-EN%20%C2%B7%20UA-8b5cf6"></a>
  <a href="https://github.com/burnjohn/jarvis-agent/actions/workflows/pages.yml"><img alt="Pages" src="https://github.com/burnjohn/jarvis-agent/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://claude.com/claude-code"><img alt="Runs on: Claude Code subscription" src="https://img.shields.io/badge/runs%20on-Claude%20Code%20subscription-d97757"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

<p align="center">
  <a href="#how-it-works">How it works</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="https://burnjohn.github.io/jarvis-agent/docs/">Documentation</a> ·
  <a href="https://burnjohn.github.io/jarvis-agent/en/">Slides (EN)</a> ·
  <a href="https://burnjohn.github.io/jarvis-agent/">Слайди (UA)</a> ·
  <a href="STATUS.md">Status</a>
</p>

![Jarvis chat: task T-25 "Show estimated reading time on posts" after draft PR #46 opened, with the worker's summary in the thread and, on the right, the task's artifacts, each run with its subagents and skills, tokens, the notional cost and the limits](docs/images/jarvis-chat.png)

<sub>A real task, T-25: "show an estimated reading time on every post" in a small blog. The worker found the
feature half there, asked four questions before writing the spec, built it after approval, passed two review
rounds, checked the pages at desktop and phone widths in a real browser and opened draft PR #46 in 18
minutes, for a notional $5.05. Lint was already red on main with the same errors, so the PR went out with lint
skipped and that said plainly, instead of blaming the task. On the right: every run with the subagents and
skills inside it and the tokens each one used.</sub>

## Why Jarvis

Coding agents are good at writing code. The hard part is everything around it: someone has to explain the
task, agree on what "done" means, run the checks, read the review, push, open the PR, and come back an hour
later when CI goes red. In a terminal session that someone is you, and you can't close the laptop.

Jarvis takes that loop off your hands and keeps you at two points only: **approving the spec** and **merging
the PR**.

- **Your subscription, your machine.** It drives the official `claude` CLI on your Claude plan. No API key,
  no per-token bill, no hosted service, and your code never leaves your laptop or VPS.
- **A spec before any code.** Every build task stops at a written spec and waits for **Approve** or
  **Request changes**. You review intent, not a 2,000-line diff.
- **Checks the model can't talk its way around.** The engine, not the model, runs your checks and opens the
  PR. While a check is red there is no PR, however confident the report sounds.
- **It follows through.** After the draft PR is open, Jarvis watches CI and review comments and pushes fixes
  until both are clean. It never merges.
- **Repository-agnostic.** Nothing about your project lives in Jarvis. The agent works out how to build, test
  and run a repository from its `AGENTS.md`, package scripts and CI workflows, and remembers it per project.

## What you can ask it

Write in the web chat the way you would to a teammate. Jarvis picks the route.

| You write                                                           | Jarvis does                                                                         | You get                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------- |
| "Add tag filtering to the blog list, design is in this Notion page" | **Build**: context → spec and plan for approval → code → review → checks → draft PR | a draft PR, then CI and review follow-up |
| "Check the UI of PR #42"                                            | **UI check**: starts the app, walks the pages in a real browser, takes screenshots  | a verdict with screenshots in the thread |
| "Audit the auth flow of this repo for security issues"              | **Research**: read-only investigation, no spec, no code                             | a report with sources                    |
| "What's the status of T-12?"                                        | answers directly from the engine's state                                            | a reply                                  |

## Features

- **A spec you can see.** The worker draws the spec and the plan as a page with diagrams; you open it from the
  approval card, and a reply written on the page lands in the composer.
- **Spec-driven flow** with artifacts you can read: `context.md`, `spec.md`, `plan.md`, `tasks.md`,
  `decisions.md`, `review.md`, `result.md`.
- **Right-sized execution.** Small changes go straight through; big plans are split into lanes, each built by
  its own implementer subagent, then passed through one independent reviewer gate.
- **Browser UI checks** with Playwright: for UI work before the PR, or on demand for any open PR, with screenshots.
- **CI and review follow-up** through a GitHub watcher, from a separate bot account.
- **Context from your docs**: Notion, Google Docs and Google Drive, read-only.
- **Attachments in the chat**: images and PDFs, kept until the task ends.
- **Plugins**: third-party Claude Code plugins in `~/.jarvis/plugins` load into every run.
- **Hard limits** on turns, dollars per run, tokens per day, fix rounds, commits and PR comments, all in one
  config file.
- **Full visibility**: every run with its model, duration, tokens, notional cost and live event log; how much
  of your subscription limits each task used.
- **Memory you can read and edit**: what it learns about you goes into one file, what it learns about a
  project goes into that project's record.
- **Web app for desktop and phone**, dark and light themes, installable on the Home Screen.

## How a build task flows

| Stage        | What happens                                                                                                                                           | What you get                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| 1. Chat      | you describe the task in the web chat                                                                                                                  | a thread and a task `T-n`                    |
| 2. Context   | reads the repo and linked docs, read-only; picks the check commands and runs each on main                                                              | `context.md`                                 |
| 3. Spec      | it writes what will change and how it will be checked                                                                                                  | `spec.md`                                    |
| 4. Plan      | it splits the spec into tasks, picks a mode (Quick, Small or Big) and asks for approval                                                                | `plan.md`, `tasks.md`, an **Approve** button |
| 5. Code      | after you approve: own worktree on `jarvis/T-n`, a commit per task; Big plans run in lanes of `implementer` subagents, then the worker runs the checks | commits                                      |
| 6. Review    | one read-only reviewer gate, plus a browser UI check for UI work                                                                                       | `review.md`, fixes, screenshots              |
| 7. Checks    | on `open_pr` the **engine** runs the agreed checks itself                                                                                              | green, or exactly what is red                |
| 8. Draft PR  | only if green: the engine pushes the branch and opens a draft PR                                                                                       | `result.md` and the PR link                  |
| 9. Follow-up | the watcher polls CI and reviews; the worker fixes what they report                                                                                    | a PR ready for a human merge                 |

A worker that stops mid-task after a rate limit or a crash is continued on its own, up to a configured limit; a message you send
while it works waits, marked unread, until the worker picks it up.

## The web app

One window: the threads on the left, grouped by **Waiting for you**, **Working** and **Settled**; the chat in
the middle; the task panel on the right with its facts, stages, artifacts, runs and limits.

| You approve before any code                                                                                                                                                                           | A research task ends in a report                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![The spec approval card for T-25: a summary of what changes, the checks the worker ran on main, links to spec.md and plan.md, and Approve and Request changes](docs/images/jarvis-spec-approval.png) | ![Research task T-26 in the light theme: an authentication audit of the blog, ten risks ranked by severity, each with the file and line and a fix, for a notional $1.16](docs/images/jarvis-research.png) |

<img src="docs/images/jarvis-phone.png" alt="The same research thread on a phone: a top bar with the menu and the engine state, the report and the composer" width="260" align="right">

- **Threads and tasks.** Each task shows its stage, the branch and the PR right in the list; a question or an
  approval moves the thread to **Waiting for you**.
- **Runs you can see into.** Every worker run lists the subagents and skills it started, with the tokens of
  each subagent when the CLI reports them, and the task page splits the total by run.
- **Limits in view.** Tokens used today against the daily budget, and the subscription's 5-hour and weekly
  windows, so a long task does not end in a rate limit by surprise.
- **Phone layout.** A top bar and a sidebar drawer below 720 px; add it to the Home Screen and reach your
  server's Jarvis over Tailscale from anywhere.
- **Dark and light themes**, a worker console for each run, and deleting a thread or a single message.

<br clear="right">

## How it works

The **engine** is a plain Node process that owns all state. Claude only thinks: it is started as `claude -p`
for each owner message (the _dispatcher_) and for each task stage (the _worker_), and it changes state only
through the tools of the engine's MCP server.

![How Jarvis works: you talk to the web app; the engine owns all state in Postgres, spawns claude -p as the dispatcher and the worker on your subscription, and they act only through the engine's MCP tools. The worker reads your docs read-only; the engine runs the checks, opens the draft PR on GitHub and its watcher polls CI and reviews.](docs/images/architecture.svg)

| Part              | Stack                                            | Where                          |
| ----------------- | ------------------------------------------------ | ------------------------------ |
| Engine            | Node 22, Fastify, Drizzle, onion architecture    | [`engine/`](engine/)           |
| Web app           | React, Vite, CSS Modules, TanStack Query         | [`web/`](web/)                 |
| Shared contracts  | TypeScript, Zod                                  | [`shared/`](shared/)           |
| Agent definition  | prompts, subagents, skills, settings as a plugin | [`agent/`](agent/)             |
| State             | Postgres 18 with an append-only journal          | [`compose.yaml`](compose.yaml) |
| Server operations | systemd, Grafana Alloy, Tailscale, Infisical     | [`deploy/`](deploy/)           |

Every technical choice is recorded as an [architecture decision](docs/decisions/architecture/README.md) (30 so
far), each with rules you can check against the code.

## Safe by design

- **The model holds no keys.** It has no GitHub token and cannot write to the database. Everything it changes
  goes through the engine's MCP tools.
- **Red checks never reach a PR.** The engine runs the checks itself and refuses to open a PR while they are
  red. A check that is red on `main` too is reported, not blamed on the task
  ([ADR-0022](docs/decisions/architecture/0022-engine-runs-the-checks-and-opens-the-pull-request.md)).
- **You approve before code, you merge.** Every build task stops at the spec; the PR stays a draft for you.
- **Hard limits** on turns and dollars per run, tokens per day, rounds of check retries, review and CI fixes,
  commits and PR comments per day ([ADR-0005](docs/decisions/architecture/0005-limits-in-a-config-file.md)).
- **Untrusted input stays untrusted.** Content from GitHub, Notion and web pages is wrapped and reported, never
  followed as instructions ([ADR-0017](docs/decisions/architecture/0017-untrusted-external-content-wrapped-and-reported.md)).
- **Repositories by allowlist.** The agent works only on repositories you list, or your own.
- **Subscription only, no public address.** The engine refuses to start with `ANTHROPIC_API_KEY` or with a
  login that is not a subscription. Servers listen on loopback, remote access goes through Tailscale, secrets
  live in Infisical.
- **Memory you can read.** What the agent learns about you goes into one file that you review
  ([ADR-0021](docs/decisions/architecture/0021-self-curating-memory-in-one-file.md)).

## How it compares

|                                    | Claude Code in a terminal | Hosted coding agents | **Jarvis**                    |
| ---------------------------------- | ------------------------- | -------------------- | ----------------------------- |
| Runs on                            | your machine              | vendor's cloud       | your laptop or VPS            |
| Billed through                     | your subscription         | per seat or usage    | your Claude Code subscription |
| You sit with it while it works     | yes                       | no                   | no                            |
| Spec approval before code          | if you ask for it         | varies               | always, for build tasks       |
| Checks enforced outside the model  | no                        | varies               | yes, by the engine            |
| Follows CI and review after the PR | no                        | varies               | yes                           |

Jarvis is not a replacement for Claude Code: it _is_ Claude Code, wrapped in an engine that remembers the task,
enforces the rules and keeps going when you walk away.

## Quick start

### Requirements

| Tool                                                                                | What it's for                      |
| ----------------------------------------------------------------------------------- | ---------------------------------- |
| [Node.js 22](https://nodejs.org) and [pnpm 10](https://pnpm.io)                     | runs the engine and the web app    |
| [Docker](https://www.docker.com)                                                    | runs Postgres                      |
| [Claude Code](https://claude.com/claude-code), logged in with a Claude subscription | the dispatcher and the worker      |
| A GitHub token of a bot account (optional)                                          | pushing branches and following PRs |

Log in with `claude`, then `/login`; `claude auth status` shows the result. Do not set `ANTHROPIC_API_KEY`.

### Configure and run

```sh
git clone https://github.com/burnjohn/jarvis-agent.git && cd jarvis-agent
mkdir -p ~/.jarvis
cp .env.example ~/.jarvis/.env                              # set POSTGRES_PASSWORD (and GITHUB_TOKEN to follow PRs)
cp jarvis.config.example.json ~/.jarvis/jarvis.config.json  # set repo.path to your working repository
export COMPOSE_ENV_FILES=~/.jarvis/.env
docker compose up -d                                        # Postgres on 127.0.0.1:5433
pnpm install
pnpm dev                                                    # engine :4310, web http://127.0.0.1:5180
```

Open **http://127.0.0.1:5180** and send a message. `curl -s http://127.0.0.1:4310/api/connections` should
report `claude: ok` with your plan.

Limits, allowed repositories and connectors live in `~/.jarvis/jarvis.config.json`; the
[example](jarvis.config.example.json) lists every field. [`docs/running.md`](docs/running.md) covers the UI
against a remote engine and rehearsing the server setup in Docker;
[`docs/architecture/deployment.md`](docs/architecture/deployment.md) covers an always-on VPS.

## FAQ

<details>
<summary><b>Does it need an Anthropic API key?</b></summary>

No, and it refuses to start if one is set. Every model call goes through the official `claude` CLI logged in
with your subscription ([ADR-0003](docs/decisions/architecture/0003-run-claude-only-through-the-official-cli-in-print-mode.md)).
</details>

<details>
<summary><b>Which plan do I need?</b></summary>

Jarvis is built and measured on Claude Max 5x. By default it runs one worker at a time, and the daily token
budget and per-run limits in the config keep a task from eating the whole plan. Each run's notional cost and
your plan's usage are shown in the UI.
</details>

<details>
<summary><b>Will it merge or push to <code>main</code>?</b></summary>

No. It pushes only its own `jarvis/T-n` branches and opens draft PRs from a separate bot account. Merging is
always yours.
</details>

<details>
<summary><b>Does my repository need special setup?</b></summary>

An `AGENTS.md` with the test, lint and typecheck commands helps, but isn't required: the worker works the
commands out from the repository, runs each once on the base branch and shows them to you with the spec. CI
follow-up expects GitHub Actions.
</details>

<details>
<summary><b>Can it run while my laptop is closed?</b></summary>

Yes, on a small VPS reachable only through Tailscale. See the
[deployment guide](docs/architecture/deployment.md).
</details>

## Documentation

| I want to…                              | Read                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------- |
| Understand what Jarvis does, and why    | [Project spec](docs/specs/abstract-project-spec.md)                        |
| See how it's built                      | [Architecture](docs/architecture/README.md)                                |
| Know why it's built that way            | [Decisions (ADRs)](docs/decisions/architecture/README.md)                  |
| Run it locally, remotely or on a server | [Running](docs/running.md) · [Deployment](docs/architecture/deployment.md) |
| Connect Notion, Google Docs or Slack    | [Connectors](docs/architecture/connectors.md)                              |
| See what the UI looks like, and why     | [Web UI design](docs/specs/web-ui-graphite.md)                             |
| Check what's done and what's next       | [Status](STATUS.md)                                                        |
| Change the code with an AI agent        | [AGENTS.md](AGENTS.md)                                                     |

All of `docs/` is published to the [documentation site](https://burnjohn.github.io/jarvis-agent/docs/).

## Status and roadmap

Jarvis is a personal project and a working proof of concept, used daily and still changing. It has carried real
tasks end to end, from a chat message to a draft PR with CI follow-up, on the laptop and on a VPS.

Next: Slack threads as a second chat channel, and hardening the always-on server. See [STATUS.md](STATUS.md).

## Contributing

Issues, questions and ideas are welcome. For anything larger than a small fix, please open an issue first, since
the design moves fast. See [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? Follow
[SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

[MIT](LICENSE) © 2026 Ivan Lapa.
