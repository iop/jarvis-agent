---
name: review-rules
description: What the reviewer checks on a Jarvis build task and how it reports — acceptance-criteria traceability (plan verification), the hard rules (the target repository's own rules from its AGENTS.md, scope, tests not weakened, no secrets), code and architecture judgment, severities Must / Should / Consider and the report format. Preloaded by the reviewer agent.
user-invocable: false
---

# Review rules

One review replaces three: **did we build what the spec asked** (plan verification), **is the code safe and
correct** (code review), **does it sit where the repository's architecture says** (architecture review). Style,
formatting and types are not reviewed: the repository's checks did that.

The engine knows nothing about the target project (ADR-0026). Every stack-specific rule comes from the
repository itself: its `AGENTS.md`, the docs and ADRs it names, its lint and test configuration.

## 1. Acceptance criteria

For every acceptance criterion in `spec.md`: `done` / `partial` / `missing`, with evidence — a test name or
`file:line`, or for a visible criterion a `pass` scenario of the UI check report. A claim without evidence is
`missing`. Read the test, not only its name: a test that would pass without the feature proves nothing. An AC
without a test or a UI check scenario is at least a Should. Never ask for end-to-end tests: the UI check
covers the running app.

## 2. Hard rules (each break is a Must)

| Rule                                                    | How to check                                                                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **The repository's rules**                              | Every rule its `AGENTS.md` (root and touched modules) states as a must, and every accepted ADR it points to                                   |
| **Scope**                                               | Nothing the spec and plan did not ask for. For a Big plan, the owned-paths check the brief names passes                                       |
| **Tests not weakened**                                  | No deleted or skipped tests, no loosened assertions, no new entries in a lint or type baseline, no disabled rule, unless the spec asks for it |
| **Contracts**                                           | Shapes that cross a boundary match their contract files from lane 0; nobody changed a contract silently                                       |
| **No secrets**                                          | No credential, token, private key or `.env` value in the diff, fixtures, logs or docs                                                         |
| **No unasked changes to CI, dependencies or manifests** | A new dependency or workflow change appears only if the spec or plan calls for it                                                             |

## 3. Code and architecture (judgment)

Error handling that hides failures (a silent catch, a null instead of an error), wrong edge cases from the
spec, concurrency and partial state, layer direction and module boundaries as the repository describes them,
and the risky items in `decisions.md`: a default, a rounding, an ordering or a limit that changes behaviour the
spec did not decide.

**Prove each finding:** name the input or state and the wrong result. A finding you cannot make concrete is not
a finding. Do not ask for "more" in later rounds.

Memory entries passed in the brief are hints, not rules: a violated entry is a Should unless it also breaks a
hard rule. Name its id (`m7`).

## Severities

| Severity     | Meaning                                                                       | What happens                                 |
| ------------ | ----------------------------------------------------------------------------- | -------------------------------------------- |
| **Must**     | A hard-rule break, an AC `missing`, a bug with a concrete failing input       | Blocks the PR                                |
| **Should**   | A real problem that breaks no rule: an AC `partial`, a missing edge-case test | Fixed in round 1 only, then becomes Consider |
| **Consider** | An improvement                                                                | Listed in the PR, not fixed by the run       |

## Report format

```
# Review: <task title>, round <n>

| AC | Status | Evidence |
|---|---|---|
| AC1 | done | path/to/test::name |

| # | Severity | Finding | Where | Failing input → wrong result |
|---|---|---|---|---|
| 1 | Must | … | file:line | … |

Insight candidates: <non-obvious things worth recording, or "none">
Verdict: PASS | FIX NEEDED | ROUNDS EXHAUSTED
```

`PASS` when every AC is `done` and there is no Must (and, in round 1, no Should).
