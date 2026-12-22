# Specs

What Jarvis does and why. One file per feature: `docs/specs/<feature-slug>.md`.

| Spec | Status |
|------|--------|
| [Abstract Project Spec](abstract-project-spec.md) — Jarvis: from task to verified PR | draft (2026-10-26) |
| [Web UI design brief](web-ui-design.md) — chat + admin screens for the owner's design | draft (2026-10-26) |
| [Graphite — web UI redesign](web-ui-graphite.md) — one sidebar, task panel, dark/light, dot grid + aurora | draft (2026-11-30) |
| [UI verification of a change before the PR](ui-verification.md) — Playwright MCP, `ui-tester` subagent, screenshots in the PR | draft (2026-11-08) |
| [UI check on demand](ui-check-on-demand.md) — "test this PR": a `ui_check` task kind, criteria from the diff and the PR body | draft (2026-11-08) |
| [Run retrospective](run-retrospective.md) — after a long task, analyze the runs' token spend and propose only savings ≥ the threshold | draft (2026-11-09) |
| [Agent capabilities](agent-capabilities.md) — a page listing skills, subagents and MCP servers, and the owner's own skills and subagents as a second plugin | draft (2026-11-10) |
| [Research tasks](research-tasks.md) — a `research` task kind for reviews, audits and investigations: read-only worker, report instead of spec/PR | draft (2026-12-02) |
| [Attachments in the chat](chat-attachments.md) — images and PDF in a thread, kept on Jarvis's disk until the task ends and opened by the agent | accepted (2026-12-06) |
| [Visual spec explainer](visual-spec-explainer.md) — the spec reaches the owner as a page with diagrams, drawn by the worker and opened from the decision card in a sandbox; spec.md and plan.md stay for agents | implemented (2026-12-06) |
