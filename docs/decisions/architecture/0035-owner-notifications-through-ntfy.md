---
status: accepted
date: 2026-12-22
decision-makers: ['owner'] # owner: pushes on the phone and the desktop when Jarvis waits; agreed to ntfy (2026-12-22); drafted by Claude
scope:
  [
    'engine/src/application/ports/owner-notifier.ts',
    'engine/src/application/supervision/notify-owner.ts',
    'engine/src/infrastructure/notifications/**',
    'engine/src/infrastructure/config/env.ts',
  ]
supersedes: []
superseded-by: []
---

# ADR-0035: The engine tells the owner about a waiting task with a push through ntfy

Related: ADR-0015 (secrets), ADR-0016 (the tailnet), ADR-0022 (what only the owner can decide).

## Context and Problem Statement

Tasks stood still for days because they waited for the owner and nothing outside the open web page said so.
The owner wants a push on the phone and on the desktop.

## Considered Options

- **ntfy.** Chosen: one HTTP POST to a topic URL, no account, no dependency, apps for iOS, Android and the
  browser on the desktop. The same code works with a self-hosted server later.
- Web Push from the Jarvis web app. Rejected for now: it needs a service worker, keys, stored subscriptions
  and a library; on iOS only for an installed web app.
- Slack or Telegram. Rejected: a bot, a token and a chat to maintain for one line of text.

## Decision

- `NTFY_URL` (`https://ntfy.sh/<topic>`) turns notifications on. Whoever knows the topic can read it, so the
  URL is a secret: Infisical or `~/.jarvis/.env`, redacted in logs, never in an error message.
- A notice passes through someone else's server. It says the task id and what it waits for. It never carries
  a title, a question, a repository or a link.
- The supervision tick looks for tasks that wait: a spec to approve, a question, a permission, a worker that
  stopped with nothing queued, a pull request that is ready (CI green, or no CI after ten minutes), a
  failed task. Tasks on hold are left out.
- One push after the wait has lasted a minute, one reminder after an hour, then silence. A ready pull
  request and a failure get no reminder. A wait older than a day is not announced.
- What was sent is an `owner_notified` event in the task's journal, so a restart does not repeat it.
- After a failed send the engine waits five minutes. A notification never stops other supervision.

## Consequences

- Delivery depends on ntfy.sh. The web UI stays the source of truth.
- If the engine stops between the send and the journal note, the owner gets that push twice.
- The owner opens Jarvis by hand: the notice has no link, because it would show the server's address.
- A wait of the dispatcher's thread that has no task is not announced.
