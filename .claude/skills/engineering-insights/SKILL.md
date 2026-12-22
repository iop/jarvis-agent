---
name: engineering-insights
description: "Append a non-obvious engineering lesson to the touched module's LEARNINGS.md (engine/, web/, shared/, or the root LEARNINGS.md for workspace tooling and local dev). Reads the file first and extends an existing entry instead of duplicating it. Use at the end of a substantive session, or the moment something non-obvious surfaces mid-task."
when_to_use: "Finished a task that involved a real problem, fix, or discovery; hit a dead end worth recording; found surprising library, tooling, or framework behaviour; or the user says 'log this', 'capture what we learned', 'update learnings', 'write it down', 'інсайти', 'запиши що ми дізнались'."
---

# Engineering insights

Each module keeps its own `LEARNINGS.md` next to its code: `engine/LEARNINGS.md`, `web/LEARNINGS.md`,
`shared/LEARNINGS.md`. Workspace-wide tooling and local-dev lessons (pnpm, Docker, compose, the dev
stack) go in the root `LEARNINGS.md`. These are for the agents that build Jarvis. They are not the
product's own memory (`~/.jarvis` profile, ADR-0021).

## Before writing

**Read the target `LEARNINGS.md` in full before writing.** If the lesson is already there, extend that
entry. Never add a second copy.

## Editing rules

- **Never overwrite.** Insert with `Edit`, never `Write`: `Write` replaces every existing entry.
- Anchor the edit on the section heading and put the new entry directly under it. Leave the rest of the
  file byte-identical.
- One entry per edit.
- Never reword, reformat or delete an entry you didn't just write. To correct an old one, add a new dated
  entry that supersedes it.

## Where to file

Pick the matching section: What Works · What Doesn't Work · Codebase Patterns · Tool & Library Notes ·
Recurring Errors & Fixes · Session Notes · Open Questions.

## What qualifies

Record only what would change a future session's behaviour:
- Name the exact file, function, command or observed behaviour.
- Date the entry: `### YYYY-MM-DD — short title`.

Skip general best practice, one-off context, and anything obvious from reading the code. If nothing
clears that bar, write nothing and say so.

The level of specificity required is in [examples.md](examples.md). The sources behind this design are in
[references.md](references.md).
