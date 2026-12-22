# Visual spec explainer — Implementation Record

**Goal:** the spec reaches the owner as a page with diagrams, drawn by the worker and opened from the decision
card in a sandbox. `spec.md` and `plan.md` stay for agents.

**Spec:** [`docs/specs/visual-spec-explainer.md`](../specs/visual-spec-explainer.md) (VIS-01…VIS-14).
**ADR:** [`0033`](../decisions/architecture/0033-visual-explainer-page-served-in-a-sandbox.md).

The first draft of this plan had a button, a request message and a status route. The owner chose the
automatic design on 2026-12-06 (the page is a step of the spec stage, the card leads with it, answers go
through the existing request-changes path), so those parts were never built.

## What was built

| Part | Where | Requirements |
| --- | --- | --- |
| Vendored skill (`LICENSE`, `VERSION`, no video, PPTX, extension or MCP server) | `agent/skills/visual-explainer/**`, `agent/README.md` | VIS-04…VIS-06 |
| Worker step: draw, render with Node, fix up to 3 times, redraw on changes | `agent/prompts/worker.md` (stage 3, step 4; the return-changes paragraph) | VIS-04…VIS-07 |
| `ArtifactStore.readExplain`, `GetExplain` | `engine/src/application/{ports,queries}`, `engine/src/infrastructure/artifacts` | VIS-08, VIS-12 |
| Route with the sandbox policy, font-link removal, reply bridge | `engine/src/presentation/http/{explain-page.ts,routes/tasks.ts}` | VIS-08, VIS-09, VIS-11, VIS-12 |
| `explain` flag on the decision card, set only for a current page | `shared/src/api/threads.ts`, `engine/src/application/tasks/submit-spec.ts` | VIS-01, VIS-02 |
| Card, frame, reply listener | `web/src/features/chat/messages/{DecisionCard,ExplainFrame}.tsx`, `ThreadView.tsx` | VIS-01, VIS-03, VIS-10, VIS-13 |
| Tests | `api.test.ts`, `spec-review.test.ts`, `file-artifact-store.test.ts`, `ChatPage.test.tsx`, `ExplainFrame.test.ts`, `web/e2e/07-spec-page.spec.ts` | all |

## Verified

- A page rendered by the skill's own `plan/render.mjs` (Node 22, no browser) runs under the sandbox policy:
  its scripts work, `fetch` to the owner API is refused by the policy, and Respond reaches the parent frame.
- Playwright `07-spec-page.spec.ts` against the real engine and a fake `claude`: the card leads with the page,
  the frame is sandboxed, the page cannot reach the API, Respond fills the composer and sends nothing.

## Not done

- Cost of a page for a Big task: read it from the first real tasks.
- The e2e suite has no CI workflow yet; `06-graphite.spec.ts` has 4 failing tests on the phone layout and the
  Settled group that this work does not touch (see `web/LEARNINGS.md`).
