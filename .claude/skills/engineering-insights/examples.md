# What a LEARNINGS entry has to look like

The bar is that **an agent reading it cold, with no memory of the session, knows exactly what to do or
avoid.** If knowing it wouldn't change what the agent does, it isn't an entry.

## The test, in four questions

| Question | What it means |
|---|---|
| **Specific** | It names a file, function, command, table or observed behaviour, not a topic. |
| **Reusable** | A *future* session benefits, not just the one that found it. |
| **Actionable** | It changes a decision. If it changes nothing, skip it. |
| **Dated** | It is headed `### YYYY-MM-DD — short title`, so staleness is visible later. |

## Not entries

- ❌ "CSS modules can be tricky": a topic, not a lesson.
- ❌ "Be careful with retries": it changes no decision.
- ❌ "The scheduler schedules runs": obvious from the code.
- ❌ "Always validate input": general best practice, not project knowledge.

## Entries from this repo

✅ **It names the trap, why a type check won't catch it, and where it surfaces.** (shared, Recurring
Errors & Fixes)

> Adding `repo: z.string().nullable()` to `ThreadDtoSchema` makes the *key* required. Every literal that
> builds a `ThreadDto` stops compiling, including the web fixture `thread()` in `web/src/test/fixtures.ts`.
> Update that fixture in the same change.

✅ **It overturns the obvious approach and points at the existing data.** (engine, Codebase Patterns)

> The resolved model id of a run (`claude-sonnet-5-5`) is already stored as the keys of
> `runs.model_usage`, taken from the CLI's `result.modelUsage`. Don't parse the stream-json `init` event or
> hard-code versions. `GET /api/models` reads the latest id per alias by family word.

## Adding an entry without clobbering the file

1. **Read the whole file first.** Editing from a partial read drops content and writes duplicates.
2. **Insert with `Edit`, never `Write`.**
3. **Anchor on the section heading.** Each heading appears exactly once:

   ```
   old_string:   ## What Doesn't Work

   new_string:   ## What Doesn't Work

                 ### 2026-12-01 — <title>

                 <entry>
   ```
4. **One entry per edit.**
5. **Supersede, don't rewrite.** To correct an old entry, add a new dated one.
6. **Nothing to add is a valid outcome.**

## Placement

| Section | Holds |
|---|---|
| What Works | An approach that proved out, with the reason it did |
| What Doesn't Work | Dead ends and antipatterns: the most-skipped and most valuable section |
| Codebase Patterns | Conventions and architecture decisions specific to this repo |
| Tool & Library Notes | Dependency quirks and surprising framework behaviour |
| Recurring Errors & Fixes | An error seen more than once, and its fix |
| Session Notes | Dated one-line summaries of substantive sessions |
| Open Questions | Things left unresolved that are worth picking up later |
