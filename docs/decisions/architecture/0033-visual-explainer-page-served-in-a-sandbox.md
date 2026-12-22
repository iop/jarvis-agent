---
status: accepted
date: 2026-12-06
decision-makers: ['owner'] # owner: the spec reaches the owner as a page with diagrams, automatically; spec.md and plan.md are for agents; the owner answers in the chat (2026-12-06); drafted by Claude
scope:
  [
    'agent/skills/visual-explainer/**',
    'agent/prompts/worker.md',
    'shared/src/api/threads.ts',
    'engine/src/application/{tasks,queries}/**',
    'engine/src/infrastructure/artifacts/**',
    'engine/src/presentation/http/{explain-page.ts,routes/tasks.ts}',
    'web/src/features/chat/**',
  ]
supersedes: []
superseded-by: []
---

# ADR-0033: The visual explanation of a spec is a self-contained HTML file written by the worker and served in a sandbox

Extends ADR-0009 (the agent plugin), ADR-0008 (artifacts as files) and ADR-0028 (the owner API guard).
Related: ADR-0017 (untrusted content), ADR-0022 (the owner approves the spec).

## Context and Problem Statement

The owner wants Jarvis to explain a task's spec with diagrams, as the `visual-explainer` skill does on the
laptop ([spec](../../specs/visual-spec-explainer.md)). The skill writes a self-contained HTML page. Three
things need a decision: where the generator lives, where the page is stored, and how a page written by an
agent is shown without giving it the power of the web app.

The risk is real. The page is HTML with script, written by a model that has read the spec, the repository
and perhaps text from a pull request or the web. Shown on the web app's origin, such a script could call
the owner API: the API has no login (ADR-0016) and the guard of ADR-0028 only checks a header and the
origin, both of which a script on the same origin satisfies.

## Decision Drivers

- The owner reads on a phone as well as a laptop, so the page must open inside Jarvis.
- A page must not be able to act as the owner.
- No new runtime dependency.
- The generator must be reviewed code that deploys with Jarvis, not something copied onto one server.

## Considered Options

**Generator**

- **Vendor the skill into `agent/skills/visual-explainer`, pinned, with its licence.** Chosen: reviewed in
  a pull request, deployed with the plugin, the same on every run.
- Copy it into `~/.jarvis/plugin` by hand (ADR-0025). Rejected: the capabilities API writes one
  `SKILL.md` only, the skill has scripts, and a hand copy is not reviewed or versioned.
- Render pages in the engine. Rejected: the engine would need the skill's logic, and the page is the
  worker's work product.

**Where the page is served**

- **A dedicated route with a `sandbox` Content-Security-Policy, shown in a sandboxed `iframe`.** Chosen.
- The same route without the sandbox, in the web app's origin. Rejected: see the risk above.
- A separate origin or port. Rejected for now: a second listener and a second tailnet route for one page;
  the sandbox gives an opaque origin without it.
- Convert to Markdown. Rejected: it loses the diagrams, which are the point.

## Decision Outcome

1. **The skill** is vendored with its `LICENSE`, its version in a `VERSION` file, and only the parts a run
   needs (`SKILL.md`, `references/`, `kit/`, `plan/`, `templates/plan.html`). Its renderer is plain Node, so a
   run needs no browser. The worker prompt makes drawing the page a step of the spec stage, before the submit.
2. **The file** is `<artifactsDir>/explain.html`. It is not one of the five SDD artifact names
   (`ArtifactNameSchema`), so the existing artifact routes and lists do not change.
3. **The route** `GET /api/tasks/:id/explain` reads the file and answers with
   `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline';
   script-src 'unsafe-inline'; img-src data:; font-src data:`, `X-Content-Type-Options: nosniff` and
   `Cache-Control: no-store`. `sandbox` without `allow-same-origin` gives the page an opaque origin even when
   it is opened in its own tab; `default-src 'none'` blocks every request it could make. The engine also
   removes the renderer's web-font links, so the page names no network address.
4. **The viewer** is an `iframe` with `sandbox="allow-scripts"` and no `allow-same-origin`, in the decision
   card, plus a link that opens the page in its own tab.
5. **The reply path.** The engine adds a small script and a `[data-send-back]` marker to the served page, so
   the skill's reply code calls `window.glimpse.send`, which posts the reply to the parent window. The web app
   accepts a message only when its source is one of its own explain frames, checks its shape and size, and puts
   the text in the composer. The owner sends it. The text is data, never an instruction (ADR-0017).
6. **The card flag.** When the worker submits the spec, the engine sets `explain: true` on the decision card
   if the page is not older than `spec.md` and `plan.md`. The card then leads with the page and does not list
   the Markdown files; otherwise it behaves as before. No new message kind, route or migration.
7. **The answers.** Free text sent while the spec card is open already counts as a request for changes with
   that text as the comment (ADR-0022). The worker applies the answers, draws the page again and submits again.

### Consequences

- Good: no new dependency; the page can neither read the owner API nor send data out.
- Good: a page opened on its own is still sandboxed.
- Good: a failure to draw never blocks a task; the card falls back to the Markdown files.
- Bad: a page may not load a library or a font from a CDN. The skill's own kit is inline, so nothing it
  needs is lost, but the page uses fallback fonts and a figure that needs a CDN library is drawn by hand.
- Bad: vendored files (about 1 MB) must be updated by hand.
- Bad: each page costs worker tokens.
- Bad: the reply path depends on the skill's reply code; a skill update needs the bridge checked again.

## Confirmation

- RULE: `explain.html` is served only with the sandbox policy and `nosniff`.
  CHECK: `api.test.ts` (HTTP, headers)
- RULE: a request made from the page to the owner API fails.
  CHECK: `web/e2e/07-spec-page.spec.ts`
- RULE: the viewer frame has `sandbox="allow-scripts"` and never `allow-same-origin`.
  CHECK: `ChatPage.test.tsx` (the spec page) and `web/e2e/07-spec-page.spec.ts`
- RULE: the page contains no network address.
  CHECK: `api.test.ts` (font links removed) and the worker prompt rule
- RULE: no new runtime dependency in `engine`, `web` or `shared`.
  CHECK: the `package.json` diff of the feature
- RULE: the vendored skill keeps its licence and a version file.
  CHECK: review
