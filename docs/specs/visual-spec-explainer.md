# Visual spec explainer

> Every task's spec reaches the owner as one page with diagrams. The worker draws it, the card in the
> thread opens it, and the owner answers in the chat. `spec.md` and `plan.md` stay for agents. Storage,
> serving and the sandbox are decided in
> [ADR-0033](../decisions/architecture/0033-visual-explainer-page-served-in-a-sandbox.md).

## 1. Why

The owner approves a task on `spec.md` and `plan.md`, two Markdown files of tables and requirement IDs.
Reading them on a phone takes long, and a flow or a set of states is easier to judge as a picture. The owner
already reads specs as pages on the laptop with the `visual-explainer` skill; the server's Jarvis could not.

## 2. Boundaries

**Goals**

- When a worker submits a spec, the decision card says the spec is ready and opens a page with diagrams of
  the task's spec and plan, in the language the owner wrote the task in.
- The page opens inside Jarvis, on a laptop and on a phone, with no file copied by hand.
- What the page asks (options with a suggested answer) reaches the chat as one reply the owner sends; the
  worker applies the answers and draws the page again.

**Non-goals**

- Explaining documents outside a task (a repository's `docs/specs/`).
- Video, slides or PPTX output.
- Editing the spec from the page. Changes go through the chat and the decision card.
- Pages for `research` and `ui_check` tasks, which have no spec to approve.
- Drawing a page for a card written before this feature. It shows the Markdown files as before.

**Anti-goals**

- Agent-written HTML running with the web app's origin, cookies or API access.
- A page that loads anything from the network.
- A new runtime dependency of the engine or the web app.

## 3. Decisions

| Question | Decision |
| --- | --- |
| Trigger | Automatic: drawing the page is a step of the worker's spec stage, before it submits |
| Where the generator lives | The `visual-explainer` skill, vendored into `agent/skills/` with its MIT licence and a `VERSION` |
| Who writes the page | The task's worker, from `spec.md`, `plan.md` and the code they cite, rendered with Node |
| Output | `explain.html` in the task's artifacts directory, one self-contained file |
| What the card shows | The page when it is current, else the Markdown files as before |
| Where it opens | In the thread inside a sandboxed frame, or in a tab of its own |
| Reply from the page | One markdown block, put into the composer by the page's own button |

## 4. Requirements

### The card

- **VIS-01** WHEN a worker submits a spec and `explain.html` exists and is not older than `spec.md` and
  `plan.md`, the decision card SHALL lead with "The spec is ready" and "Open the spec page", and SHALL NOT
  list `spec.md` and `plan.md` for the owner.
- **VIS-02** IF there is no page, or it is older than either file, THEN the card SHALL show the Markdown
  previews as before. An out-of-date page is never shown as the spec.
- **VIS-03** The card SHALL offer the page in the thread and in a tab of its own.

### The worker

- **VIS-04** The worker SHALL draw the page after the last edit of `spec.md` and `plan.md`, from them and the
  code they cite, and SHALL open it with a picture of the change and one sentence.
- **VIS-05** The page SHALL show the requirement IDs and ask the owner only the decisions the spec leaves open.
- **VIS-06** IF the renderer reports an error, THEN the worker SHALL fix the page and render again, at most 3
  times, and then submit without a page and say so in the summary. A page never blocks the spec.
- **VIS-07** WHEN the owner returns the spec with changes, the worker SHALL apply each answer from the page's
  reply, draw the page again and say in the summary what changed because of the answers.

### Serving and safety

- **VIS-08** The system SHALL serve `explain.html` from a route of its own, with a `Content-Security-Policy`
  that sandboxes the page without `allow-same-origin` and allows no request of any kind, with `nosniff` and
  `no-store`.
- **VIS-09** The page SHALL contain no network address: the system removes the renderer's web-font links.
- **VIS-10** The web app SHALL show the page in an `iframe` with `sandbox="allow-scripts"` and no
  `allow-same-origin`.
- **VIS-11** A request from the page to the owner API SHALL fail.
- **VIS-12** The system SHALL answer 404 for a task without a page and for an unknown task.

### Replying

- **VIS-13** WHEN the owner presses Respond on the page, the web app SHALL put the reply into the thread's
  composer and SHALL NOT send it. Only a message from one of the app's own explain frames counts.
- **VIS-14** WHEN the owner sends text while the spec card is open, the system SHALL treat it as a request for
  changes with that text as the comment (WRK-04, unchanged).

## 5. Edge cases

| Case | Behaviour |
| --- | --- |
| The page could not be drawn | The summary says so; the card shows the Markdown files |
| The spec is long | The page may group requirements; every ID still appears |
| The browser blocks the frame | The card links to the page in a tab of its own |
| The page needs a library the sandbox forbids | The worker draws it by hand instead |
| The page opened in its own tab | The response header sandboxes it; Respond cannot reach the composer there |
| A forged message reaches the app | Ignored: its source is not one of the explain frames |

## 6. Contracts

| Where | What |
| --- | --- |
| `GET /api/tasks/:id/explain` | the page with the sandbox headers; `404` without a page or task |
| `DecisionCard` body | `explain?: boolean`, set by the engine when the page is current at submit time |

No new message kind, no new owner command and no migration.

## 7. Open questions

- Token cost of one page for a Big task. Read it from the first real tasks (`runs` table, per-run tokens).
- A page for a task already in Spec Review when this ships: the owner returns it with changes, and the new
  submit draws it.
