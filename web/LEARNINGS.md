# web: engineering learnings

**While working:** append only. Read the file before writing. If the lesson is already here, extend that
entry instead of adding a second copy. If an entry turns out wrong, add a new entry that corrects it
rather than editing history. Write entries with the `engineering-insights` skill.

**During a scheduled review** (quarterly, or when this file stops being useful):
- merge duplicates;
- delete entries about code that no longer exists;
- resolve contradictions explicitly.

## What Works

### 2026-12-01 — `IntersectionObserver` and layout features must degrade to "hidden" in jsdom

jsdom has no layout and no `IntersectionObserver`. Two features depend on them:
- the jump pill over the composer (`ThreadView.tsx`, `useOffscreenActionCard`);
- the "Show more" clamp toggle on session events (`EventRow.tsx`).

Both render nothing when the API is missing, and tests stub `IntersectionObserver` explicitly to cover the
visible case. Read the scroll direction from the observer entry (`entry.boundingClientRect.top` against
`entry.rootBounds.top`) on every callback. A value computed at render time goes stale after the user
scrolls: the arrow pointed ↑ when the card was below.

## What Doesn't Work

### 2026-12-01 — `--color-text-faint` is not a "quieter" text colour

`--color-text-faint` is contrast-bound (it passes 4.5:1), and in the dark theme it is *lighter* than
`--color-text-muted`. Using it to de-emphasise metadata makes the metadata louder. Make quiet text quieter
through size and weight instead, using `--color-text-muted`. The skill doc's "decorative only" note
describes `--color-text-faint-decor`, which is a different token.

## Codebase Patterns

### 2026-12-06 — a reply from the spec page reaches the composer through `postMessage`, checked by frame

`ThreadView` calls `useExplainReplies` (`messages/ExplainFrame.tsx`). A `message` counts only when
`event.source` is the `contentWindow` of an `iframe[data-explain-frame]` in the document and `replyOf` accepts
its shape (`source: 'jarvis-explain'`, type `visual-explainer:response`, a non-empty string under 20 000
characters). The text is appended to the draft; nothing is sent. A sandboxed frame has an opaque origin, so
`event.origin` is `"null"` and cannot be used as the check.
In jsdom, dispatch `new MessageEvent('message', { data, source: frame.contentWindow })` to test it.

### 2026-12-03 — a wide-table page opts out of the 72 rem frame with `pageWide`, not by overriding `max-width`

The task page's runs table has twelve columns; in the shared 72 rem frame its name and `Started` cells
wrapped into 4–5 lines on a wide screen. `Page.module.css` has a `pageWide` variant (`composes: page`,
120 rem) that a page module composes instead of `page`, so padding and title position stay identical.
Prose is safe there because `Markdown.module.css` caps itself at 72ch. Inside a table cell, `white-space:
nowrap` must sit on the `td` (with `normal` on the wrapping child): nowrap on each inline child alone still
lets the line break *between* them.

### 2026-12-03 — a `run_event` push updates only an already loaded run-events cache

`applyStreamEvent` appends a `run_event` to `keys.runs.events(runId)` only when something fetched that run
before, and invalidates nothing else. A view built from another query (task detail, e.g. the run steps in
`TaskPanel`) changes mid-run only if that query polls: `useTask` has a `refetchInterval` while a run is
`running`, like `useThread`.

### 2026-12-01 — the page frame lives in `components/Page.module.css`; feature modules `composes` it

All non-chat pages (Overview, Tasks, Task detail, Session, Usage, Config, Connections, Capabilities) take
their container, title, section rhythm, `lede`, light `card` and soft pills from `Page.module.css` through
`composes`. Change the frame there, not per page. Otherwise titles drift to different x/y positions.

### 2026-12-01 — scrollable regions must be focusable, or axe flags `scrollable-region-focusable`

Any element with `overflow: auto` and no focusable child needs `tabIndex={0}` plus a name. Examples are
`<main>` in `app/Shell.tsx` and the profile block in `ConfigPage.tsx`, which uses
`role="region" aria-label`. axe reports this as serious on pages whose content holds no links.

### 2026-12-06 — drag and drop needs the zone to be the element that is tested, and `File.size` is writable only by `defineProperty`

- `DropZone` handles `dragenter/over/leave/drop` on its own `div`, with a depth counter because the events fire for every child. `ThreadView` makes the zone itself the `region` landmark, so a test (or a user) dropping on the thread hits it; wrapping an inner element and firing the event on the outer `section` reaches nothing, because events bubble up, not down.
- jsdom has no `URL.createObjectURL`; `useAttachments` skips the thumbnail preview when it is missing, and the tray shows an icon instead. The tray shows the local file's size, not the stored one.
- To test the size limit without a 10 MB buffer, `Object.defineProperty(file, 'size', { value })`. `userEvent.upload` filters by the input's `accept`, so pass `userEvent.setup({ applyAccept: false })` to test a refused type.
- `fetch` stays in `api/client.ts` (ADR-0010): the upload and the PDF `HEAD` check are there too. A PDF cannot report a load error like an image, so `useAttachmentAvailable` asks with `HEAD` to show the "removed after the task ended" placeholder.

## Tool & Library Notes

### 2026-12-01 — vite dev serves stale CSS for files pulled in through `composes`

After you edit a module that other modules `composes` from (e.g. `components/Page.module.css`), the
running vite dev server keeps serving the old version to the importers. HMR doesn't follow `composes`.
Restart vite before judging the visuals. A fresh server, or `vite build`, shows the real state.

## Recurring Errors & Fixes

### 2026-12-06 — markdown task-list checkboxes are named by their item text (closes the 2026-12-01 open question)

`components/Markdown.tsx` passes each task item's text (without nested lists) to its checkbox as
`aria-label`, so axe's `label` rule passes; the native state says whether it is checked. `remark-gfm` emits no `<label>`, so any new markdown renderer needs the same override.

### 2026-11-30 — `tokens.test.ts` compared the dark block with itself

`indexOf("[data-theme='light']")` matched the header comment in `tokens.css`, not the selector, so the
"same tokens in both themes" test passed trivially. Anchor on the selector at the start of a line
(`"\n[data-theme='light'] {"`) whenever you slice `tokens.css` by theme.

## Session Notes

## Open Questions

### 2026-12-01 — markdown task-list checkboxes have no label

axe flags `label` on `input[type=checkbox]` inside rendered markdown task lists, e.g. artifacts on
`/tasks/T-9`. This predates Graphite. Fix it in `components/Markdown.*`: either an `aria-label`, or render
the boxes as non-input glyphs.
