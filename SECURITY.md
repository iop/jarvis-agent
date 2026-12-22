# Security policy

Jarvis runs an AI agent with access to your repositories, your Claude subscription and, optionally, a GitHub
token. Security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/burnjohn/jarvis-agent/security/advisories/new).

Include what you found, how to reproduce it and what an attacker could do with it. You will get an answer
within a week.

## Supported versions

Only the latest `main` is supported. There are no releases yet.

## In scope

- The agent acting outside its guardrails: writing outside its worktree, pushing to a branch other than its own,
  following instructions from untrusted content (GitHub, Notion, web pages).
- Leaking a secret from Infisical, `~/.jarvis/.env` or the environment into logs, artifacts, PRs or the UI.
- Reaching the engine or the web app from outside loopback or Tailscale.
- Bypassing the limits, the spec approval or the engine-run checks.

How Jarvis is designed to prevent these is described in [Safe by design](README.md#safe-by-design) and in the
[architecture decisions](docs/decisions/architecture/README.md).
