# Contributing to Jarvis

Thanks for your interest. Jarvis is a personal project that moves fast, so a short conversation first saves
everyone time.

## Before you start

- **Questions, bugs, ideas:** open an issue. Say what you tried, what you expected and what happened.
- **A small fix** (a typo, a broken link, an obvious bug): send a pull request directly.
- **Anything larger:** open an issue first. Technical choices are recorded as
  [ADRs](docs/decisions/architecture/README.md); a change that goes against one needs a new ADR, not just code.
- **Security problems:** do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Working on the code

1. Get it running with the [Quick start](README.md#quick-start).
2. Read [`AGENTS.md`](AGENTS.md): the modules, their test and typecheck commands, and the rules. It is written
   for AI coding agents and applies to people just the same.
3. Read the `LEARNINGS.md` of the module you touch (`engine/`, `web/`, `shared/`, or the root one).
4. Branch from `main` and keep the diff to the task: no drive-by refactors.
5. Before you push: `pnpm lint`, `pnpm typecheck` and the test command of each module you changed.

## Pull requests

- [Conventional commits](https://www.conventionalcommits.org): `feat(web): …`, `fix(engine): …`, `docs: …`.
- Say what changed, why, and how you checked it. Screenshots for UI changes, in both themes.
- Never commit a real credential, including in examples, compose files and fixtures. Only `*.example` files
  carry configuration.
- Never add `ANTHROPIC_API_KEY` or a call to the Anthropic API: Jarvis runs Claude only through the `claude`
  CLI on a subscription ([ADR-0003](docs/decisions/architecture/0003-run-claude-only-through-the-official-cli-in-print-mode.md)).

By contributing you agree that your work is licensed under the [MIT License](LICENSE).
