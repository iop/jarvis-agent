---
name: sdd-flow
description: The artifact contract of a Jarvis build task - what context.md, spec.md, plan.md (mode, lanes, owned paths), tasks.md (lanes, hand-offs), decisions.md, review.md and result.md must contain, how requirements cite sources, and the format of acceptance criteria. Use when writing or checking any task artifact.
---

# SDD artifact contract

A build task keeps its files in `<artifactsDir>` (from the run context). Start each from `${CLAUDE_PLUGIN_ROOT}/templates/<name>.md`.
Write in the owner's language (see the owner preferences); keep identifiers and code in English.
The files are the task's memory across runs: a resumed run reads them instead of redoing work. Keep them current.

## Source references

Every claim that comes from outside the task description carries a reference in square brackets:

- `[link]` - a URL exactly as given (design, Notion, Google Docs, issue, PR)
- `[repo:path]` or `[repo:path:line]` - a file in the target repository (`AGENTS.md`, docs, code)
- `[ctx:R2]` - requirement R2 in `context.md`
- `[task]` - the task description or an owner message

A requirement with no reference is an error. If it is your own inference, mark it `[inferred]` and list it
in open questions.

## context.md

- **Sources**: one row per source: reference, kind, status (`read` or `UNAVAILABLE: reason`).
- **Requirements**: numbered `R1…`, each one sentence, each with a reference, marked `explicit` or `inferred`.
- **Repository rules**: check commands, conventions, ADRs that apply, each with `[repo:…]`.
- **Open questions**: what is unknown or contradictory. Empty is allowed; hidden is not.

## spec.md

- **Goal**: what is built and why, in two or three sentences.
- **Scope**: in scope / out of scope.
- **Requirements**: numbered `FR1…`, each citing context requirements (`[ctx:R…]`) or `[task]`.
- **Acceptance criteria**: numbered `AC1…`, each testable, in EARS form:
  `When <trigger>, the <system> shall <response>.` (also `While <state>…`, `If <condition>, then…`, or the plain
  `The <system> shall…`). Each names the `FR` it verifies. No criterion without a way to check it.
- **Design**: for UI work, the design source and the screens or states it defines.
- **Constraints**: ADRs, dependency rules, performance or security limits from the repository.

No implementation detail (the "how") belongs here.

## plan.md

- **Frontmatter**: `mode` and `base` (the commit Implementing starts from; written when it starts).
- **Mode**: `quick` (1–3 files, no contract change), `small` (up to ~10 tasks, one layer) or `big` (~10+ tasks,
  or several layers such as data + backend + frontend), with one line why.
- **Approach**: how the spec will be met, with the reasoning for non-obvious choices.
- **Lanes** (Big): one block per lane, `### L<n> — <part>`, with **Owned paths** (backticked paths or globs),
  **Gotchas** (from `AGENTS.md` or memory) and **Tasks**. `L0` holds the contracts and runs first. A lane is
  one part of the code one implementer runs; two lanes never own the same file.
- **Contracts**: every shape that crosses a boundary (schema, API, shared type) as a file written in L0.
- **AC coverage**: every acceptance criterion maps to a task and a test; a visible criterion (what a person
  sees in the running app) may map to a UI check scenario (WRK-10) instead. No end-to-end lane, task or test
  file: the UI check walks the running app.
- **Verification**: the check commands from `context.md` → Check commands, exactly as they ran on the base
  (the list passed as `checkCommands` to `submit_spec_for_approval`).
- **Risks**: what could go wrong and what is assumed.

## tasks.md

The backlog of the run, one `### L<n>` section per lane (a single `### L1` in Quick and Small). Each task is one
commit-sized unit:

```
- [ ] T1 <imperative title> - files: `a.ts` - serves: AC1 - test: `path/to/test` - check: `<narrow command>`
```

The worker or the lane's implementer ticks `[x]` when the task is done and its check is green. An implementer
that hands off writes **one line** under its lane: `- Hand-off <date>: done …; next …; state: …; blocked: …;
watch out: …`. Review findings that must be fixed become new tasks in the owning lane.

## decisions.md

Decisions the spec did not take (defaults, limits, rounding, ordering, error handling, gaps filled), one line
each with why and who made it. The worker copies them from the implementers' `## Decisions I made` blocks. The
reviewer reads this file; a risky one becomes an open question in the PR.

## review.md

The reviewer's reports, one section per round, appended by the worker. The last verdict counts.

## result.md

Written at the end of the PR stage and updated after each fix round: outcome, PR link, checks run and results,
the UI check (verdict and scenarios, or the reason it did not run), the pipeline line (mode, implementer runs per lane, review rounds and verdict), acceptance criteria status
(met / not met / partially, with evidence), deviations from the plan, open items. State what was not
verified. Never record a check that was not run, and never record a UI scenario the browser did not walk.
