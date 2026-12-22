# Context: <task title>

## Sources

| Reference | Kind                          | Status |
| --------- | ----------------------------- | ------ |
| [link]    | design / notion / gdoc / repo | read   |

## Requirements

- R1 (explicit) <one sentence> [link]

## Check commands

Each runs from the worktree root with `sh -c`; each ran once on the base before any change.

| Command                     | From                | On the base                          |
| --------------------------- | ------------------- | ------------------------------------ |
| `cd server && npm test`     | [repo:AGENTS.md:47] | green                                |
| `cd client && npm run lint` | [repo:AGENTS.md:48] | red on base: `7 problems (7 errors)` |

## Repository rules

- <rule> [repo:AGENTS.md]

## Open questions

- None.
