---
mode: quick | small | big
base: <commit> # written when Implementing starts; owned paths and the reviewer's diff are measured from it
---

# Plan: <task title>

## Mode

<quick | small | big> — <one line why: files, tasks, layers touched>.

## Approach

<How the spec will be met and why. Non-obvious choices with their reasoning.>

## Lanes

<!-- Big mode only. One lane = one part of the code that one implementer runs (5–8 tasks per agent).
     L0 holds the contracts and runs first. Lanes run in order. brief.sh cuts a block from "### L<n>" to the
     next heading. Quick and Small: one lane "L1 — all" with the tasks, or delete this section. -->

### L0 — contract

- **Owned paths:** `path/one`, `path/two/**`
- **Gotchas:** <from the repository's AGENTS.md or memory, or "none">
- **Tasks:** T1

### L1 — <backend | frontend | data | …>

- **Owned paths:** …
- **Gotchas:** …
- **Tasks:** T2, T3

## Contracts

| Contract                           | File           | Lane |
| ---------------------------------- | -------------- | ---- |
| <API shape / schema / shared type> | `path/to/file` | L0   |

## AC coverage

| AC  | Task | Test or UI check scenario |
| --- | ---- | ------------------------- |
| AC1 | T1   | `path/to/test`            |
| AC2 | T2   | UI check #1 (visible AC)  |

## Verification

- `<check command from context.md → Check commands, as it ran on the base>`

## Risks

- <risk> → <mitigation>
