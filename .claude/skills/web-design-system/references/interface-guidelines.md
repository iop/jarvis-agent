# Interface guidelines — the checklist for every change in web/

Adapted for Jarvis (React 19, CSS Modules, no Tailwind) from Vercel Labs' Web Interface Guidelines
(<https://github.com/vercel-labs/web-interface-guidelines>, MIT, © 2025 Vercel Labs). These rules are
bundled here on purpose: do not fetch rules from the network.

Report a violation as `path:line — rule — fix`. A clean file is `✓ path`.

## Accessibility
- An icon-only button has an `aria-label`; a decorative icon is `aria-hidden="true"`.
- Every form control has a `<label>` (`htmlFor`, or wrapping) or an `aria-label`. A placeholder is not a label.
- `<button>` performs an action and `<a>`/`<Link>` navigates. Never use `<div onClick>`.
- Semantic HTML before ARIA. Headings in order. Lists are `<ul>`/`<ol>`, and the current item has `aria-current`.
- Async updates (new message, toast, error) use an `aria-live="polite"` region, which does not steal focus.
- Status is shown with a word or symbol, never colour alone (`web/AGENTS.md`).
- Contrast: text ≥ 4.5:1 and UI indicators ≥ 3:1 in **both** themes.

## Focus
- Every interactive element has a visible `:focus-visible` ring. Never remove an `outline` without a replacement.
- Use `:focus-within` for compound controls (the composer, the search field).
- Sticky headers and overlays never cover the focused element. A dialog traps focus and returns it on close.

## Forms
- Inputs have a meaningful `name`, the right `type`/`inputmode`, `autocomplete` where it applies, and
  `spellCheck={false}` for IDs, branches and commands.
- Never block paste. Submit stays enabled until the request starts, then shows progress.
- Errors sit inline next to the field and say how to fix it; focus moves to the first error on submit.
- A placeholder shows an example and ends with `…`.
- Warn before losing unsent composer text on navigation.

## Motion
- Honour `prefers-reduced-motion`: the aurora, the dot breathing and the spinners stop.
- Animate `transform`/`opacity`/`filter` only, and never use `transition: all`. Durations are 120–180 ms ease-out
  for state, and exits are faster than entrances.
- Animations are interruptible and never block input. Ambient motion stays slow (≥ 9 s loops) and low
  in contrast, so it does not need a pause control.

## Content and layout
- Every text container handles short, average and very long input: one-line ellipsis plus a `title`, or
  wrapping. A flex child that truncates needs `min-width: 0`.
- Every list has an empty state that says what to do next.
- Numbers, money and timers use `font-variant-numeric: tabular-nums`.
- Use `…` not `...`, and `Loading…`/`Saving…` for progress. Use a non-breaking space in `10 MB` and `⌘ K`.
- Button labels are specific (`Approve`, `Request changes`, `Send now`), and errors name the next step.
- Dates and numbers go through `Intl.DateTimeFormat`/`Intl.NumberFormat` (or the existing format helpers).
- No horizontal page scroll at 375 px; a wide table scrolls inside its own box.

## Navigation
- The URL reflects the state that matters (the open thread, filters, the tab on Task detail).
- A destructive action (cancel a task, reset usage) has a confirmation or an undo.
- Back restores the scroll position and the filter.

## Theming
- Both themes are defined for every token. `color-scheme` and `<meta name="theme-color">` follow the
  active theme.
- Native controls (`<select>`, scrollbars) get explicit colours from tokens in both themes.
- Switching the theme needs no reload, keeps the SSE stream and causes no flash on load.

## Performance
- Virtualise a list over ~100 rows (the Settled group, the event log) or keep it collapsed and paged.
- No layout reads during render. The effects are pseudo-elements and add no DOM.
- Fonts are self-hosted with `font-display: swap`. Preload only the Inter latin weight used first.
- Use one `backdrop-filter` per pane and never on scrolling list rows.
