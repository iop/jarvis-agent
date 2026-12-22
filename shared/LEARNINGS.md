# shared: engineering learnings

**While working:** append only. Read the file before you write. If the lesson is already here, extend
that entry instead of adding a second copy. If an entry turns out wrong, add a new entry that corrects it
rather than editing history. Write entries with the `engineering-insights` skill.

**During a scheduled review** (quarterly, or when this file stops being useful):
- merge duplicates;
- delete entries about code that no longer exists;
- resolve contradictions explicitly.

## What Works

## What Doesn't Work

## Codebase Patterns

## Tool & Library Notes

## Recurring Errors & Fixes

### 2026-11-30 — a new `.nullable()` field on a DTO is a required key

`repo: z.string().nullable()` on `ThreadDtoSchema` allows a null *value*, but the *key* must still be
present. Every object literal that builds the type stops compiling. That includes the web fixture
`thread()` in `web/src/test/fixtures.ts`, plus any engine test helpers. Update them in the same change.
Use `.nullish()` only where sibling fields are already optional.

## Session Notes

## Open Questions
