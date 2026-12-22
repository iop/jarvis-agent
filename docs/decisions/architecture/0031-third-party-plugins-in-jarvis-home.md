---
status: accepted
date: 2026-12-06
decision-makers: ['owner'] # owner: install ponytail for Jarvis the right way; drafted by Claude
scope:
  [
    'engine/src/infrastructure/claude/{run-args,run-context,run-files}.ts',
    'engine/src/infrastructure/config/jarvis-home.ts',
    'engine/src/container.ts',
  ]
supersedes: []
superseded-by: []
---

# ADR-0031: Third-party plugins the owner installs by hand live in `~/.jarvis/plugins/<name>` and load into every run

Extends ADR-0009 and ADR-0025: the built-in plugin is `agent/`, the owner's own skills are one plugin in
`~/.jarvis/plugin`; this adds plugins written by someone else.

## Context and Problem Statement

The owner wants a published Claude Code plugin (ponytail: always-on rules injected by hooks, plus commands)
to shape Jarvis runs the same way it shapes his own sessions. ADR-0009 keeps the personal `~/.claude`
plugins out of runs on purpose (`--setting-sources project,local`). On the server the dispatcher and the
worker nevertheless read the `user` source whenever `connectors.claudeAi` is non-empty (ADR-0027), so a
plugin installed with `claude plugin install` reaches them by a side effect, and a `ui_check` run reads
`user` too. Which runs get the plugin then depends on an unrelated setting. ADR-0025's plugin is a single
`jarvis-owner` plugin written through the HTTP API; a third-party plugin with hooks does not fit it.

## Decision Drivers

- Which plugins a run has must not depend on connectors or on the owner's personal `~/.claude`.
- Runs read untrusted text; they must not be able to rewrite the plugin's hooks or prompts.
- No new dependency, no new API surface, no installer in the engine.

## Considered Options

- **A directory of plugins, `~/.jarvis/plugins/<name>`, each passed as one more `--plugin-dir`.**
- Leave the plugin in user scope. Rejected: it loads by accident, only for some runs, and ADR-0009's
  isolation is then false.
- Copy it into `~/.jarvis/plugin` (ADR-0025). Rejected: that directory is one plugin whose items the API
  writes and backs up; a vendor plugin's hooks and manifest would be mixed into it and overwritten on update.
- Install through an owner API. Rejected: a plugin ships executable hooks, so the install must stay a manual
  act of the owner, as `servers.json` does.

## Decision Outcome

Chosen: **`~/.jarvis/plugins/<name>`, loaded for every role and task kind.**

`buildRunArgs` adds `--plugin-dir ~/.jarvis/plugins/<name>` after the owner plugin, for each direct
subdirectory that has `.claude-plugin/plugin.json`, sorted by name. The composition root scans the directory
when it builds a run's context, so an install or removal applies from the next run. Nothing in the engine
writes there: the owner installs a plugin by cloning or copying it, and removes it by deleting the directory.

The worker's deny list gets `Edit` and `Write` on `~/.jarvis/plugins/**`, even before it exists, as for
ADR-0025. No MCP tool and no HTTP route reads or writes it. The ADR-0025 known limit applies unchanged: a
worker with `Bash` is not stopped by the permission layer from writing there by shell.

The plugin's `userConfig` is not set up by `--plugin-dir`, so a plugin that needs a value must work on its
defaults. A plugin that sends data out (a webhook) must keep that off by default; the owner checks that
before installing.

### Consequences

- Good: the plugins of a run are explicit and the same for the dispatcher, the worker and `ui_check`.
- Good: the owner's `~/.claude` and `~/.claude-personal` stay out of runs, as ADR-0009 says.
- Bad: a plugin the owner installs here is unreviewed text and code that every run follows and executes as
  `jarvis`; it is updated by hand (`git pull` in its directory).
- Bad: it also stays in user scope if installed there, and then loads twice on a server with connectors;
  the owner uninstalls the user-scope copy.

## Confirmation

- RULE: every role's run gets `--plugin-dir` for each plugin in `~/.jarvis/plugins`, after the owner plugin.
  CHECK: `engine/src/infrastructure/claude/run-args.test.ts`
- RULE: only directories with a manifest count, in name order.
  CHECK: `engine/src/infrastructure/config/jarvis-home.test.ts`
- RULE: a worker may not edit or write under `~/.jarvis/plugins`.
  CHECK: `engine/src/infrastructure/claude/run-files.test.ts`
