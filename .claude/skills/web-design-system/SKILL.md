---
name: web-design-system
description: Jarvis web UI design system "Graphite" — tokens for the dark and light themes, depth, the dot grid and aurora, component anatomy (sidebar, thread row, status block, cards, composer, task panel) and the interface rules every change in web/ must pass. Use whenever you build, restyle, test or review anything under web/src — components, CSS Modules, tokens.css, layout, themes, motion — even for a small visual fix.
---

# Graphite — Jarvis web design system

The spec is the source of truth: [`docs/specs/web-ui-graphite.md`](../../../docs/specs/web-ui-graphite.md)
(requirement IDs `GR-*`). The visual reference is the canvas "Jarvis — redesign draft"
(<https://claude.ai/artifact/KL8sFsBFgynFoCDaJNCfcc>). This skill tells you how to apply both in code.
Behaviour, data and routes come from [`docs/specs/web-ui-design.md`](../../../docs/specs/web-ui-design.md).

Read before you start:
- `references/interface-guidelines.md`: the checklist every UI change passes (accessibility, focus,
  forms, motion, content, theming). Reviewers cite it.
- `references/craft.md`: how to keep the look intentional rather than templated.

## The look in one paragraph

A dense, near-monochrome night-navy interface (light: soft grey and white) with depth. There is one framed
window with a sidebar of threads, a centred 640 px conversation and a task panel. A 22 px dot grid fades
from the top left, and a slow four-colour aurora glows behind translucent panes. Colour belongs to
**status**: blue working, amber waiting for you, green done, red failed. The primary button is the
theme inverted, not a brand hue.

## Hard rules

1. **Colour literals live only in `web/src/styles/tokens.css`** (`web/AGENTS.md`). Components use semantic
   tokens (`--color-text-muted`, `--shadow-card`), never palette names or hex.
2. **Every token exists in both themes.** Add a token to `:root` (dark) and to `[data-theme='light']` in the
   same edit. A token missing from one theme is a bug.
3. **Status is never colour alone**: a symbol or a word goes with it (stage labels, check icons, `Live`).
4. **Text ≥ 4.5:1, indicators ≥ 3:1** in both themes, measured over the brightest aurora point under that
   surface. Secondary text is `--color-text-muted`, never an opacity on `--color-text`.
5. **Effects are CSS only**: no JS animation loops, no canvas or WebGL, no new dependency. Animate only
   `transform`, `opacity` and `filter`; never `transition: all`.
6. **`prefers-reduced-motion: reduce`** stops the aurora, the dot breathing and the spinners (a spinner
   becomes a static symbol).
7. **Icons** come from `components/Icon.tsx` (Lucide, 1.75 stroke, 14/16/20 px). An icon-only control has
   an `aria-label` and a tooltip; a decorative icon is `aria-hidden`.
8. **Mono** (JetBrains Mono) for IDs, branches, SHAs, commands and money; tabular figures in tables
   and timers.

## Tokens

Names are roles. Values: spec GR-15…18 and the canvas. The theme is an attribute on `<html>`
(`data-theme="dark" | "light"`), set before first paint by an inline script in `web/index.html` from
`localStorage` (`jarvis.theme`), with `prefers-color-scheme` as the fallback (GR-15).
`color-scheme` follows it.

| Group | Tokens |
| --- | --- |
| Ground | `--color-page`, `--color-window`, `--color-pane` (translucent), `--color-main` |
| Surfaces | `--surface-card` (gradient), `--surface-card-warn`, `--surface-input`, `--surface-hover`, `--surface-selected`, `--surface-chip`, `--surface-bubble` |
| Text | `--color-text`, `--color-text-strong`, `--color-text-1`, `--color-text-2`, `--color-text-muted`, `--color-text-faint` (passes 4.5:1; not quieter than muted in dark), `--color-text-faint-decor` (decorative only) |
| Lines | `--color-line`, `--color-line-2`, `--color-line-3`, `--color-line-warn` |
| Status | `--color-live`, `--color-wait`, `--color-ok`, `--color-bad`, `--color-track`, `--color-ring` |
| Action | `--surface-primary` (inverted gradient), `--color-on-primary`, `--color-bar` |
| Depth | `--shadow-window`, `--shadow-card`, `--shadow-input`, `--shadow-selected`, `--shadow-button`, `--glow-live` |
| Effects | `--dot`, `--dot-mask`, `--aurora-1…4` |
| Repo badges | `--repo-1-bg/fg` … `--repo-6-bg/fg`, picked by a stable hash of the repo name |
| Shape | radius `--radius-control` 8, `--radius-card` 12, `--radius-window` 14; spacing on a 4 px scale |

## Recipes

**Window with dot grid and aurora.** These go on the shell window only. They are pseudo-elements, so they
add no DOM and no layout:

```css
.window { position: relative; isolation: isolate; overflow: hidden;
  border-radius: var(--radius-window); background: var(--color-window); box-shadow: var(--shadow-window); }
.window::before { /* aurora */
  content: ''; position: absolute; inset: -25%; z-index: -2; pointer-events: none;
  background:
    radial-gradient(34% 38% at 22% 14%, var(--aurora-1), transparent 70%),
    radial-gradient(30% 36% at 82% 86%, var(--aurora-2), transparent 70%),
    radial-gradient(26% 30% at 62% 34%, var(--aurora-3), transparent 70%),
    radial-gradient(30% 34% at 40% 78%, var(--aurora-4), transparent 70%);
  filter: blur(48px) saturate(1.15);
  animation: aurora 22s ease-in-out infinite alternate; }
.window::after { /* dot grid */
  content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background-image: radial-gradient(var(--dot) 1px, transparent 1.4px); background-size: 22px 22px;
  mask-image: var(--dot-mask); animation: twinkle 9s ease-in-out infinite alternate; }
@media (prefers-reduced-motion: reduce) { .window::before, .window::after { animation: none; } }
```

Panes (sidebar, task panel) use `--color-pane` with `backdrop-filter: blur(18px) saturate(1.2)` and an
`@supports not (backdrop-filter: blur(1px))` fallback to `--color-window`.

**Card.** `border: 1px solid var(--color-line); border-radius: var(--radius-card);
background: var(--surface-card); box-shadow: var(--shadow-card);`. A card waiting for the owner swaps
in `--color-line-warn` and `--surface-card-warn`.

**Primary button.** `background: var(--surface-primary); color: var(--color-on-primary);
box-shadow: var(--shadow-button)`, height 32, radius 8, weight 600. A secondary button is the outline
(`--color-line-3`). There is one primary per card.

## Component anatomy

| Component | Must have | Spec |
| --- | --- | --- |
| Sidebar | brand row + theme toggle, search + filter + new thread, three groups, footer (usage, admin icons, engine state) | GR-4…7 |
| Thread row | repo badge · repo · time / title (1 line) / branch (mono) · state label; `aria-current` when open | GR-6 |
| Thread header | repo badge / repo / title, task chip, `⋯`, console, panel toggle | GR-8 |
| Owner bubble | right-aligned, `--surface-bubble`, radius 14, max 80 % | GR-9 |
| Worked-for line | `Worked for 41s ›` button + hairline, expands the run | GR-9 |
| Status block | icon · stage · sub-line · time · chevron / 7-segment bar + labels / checklist / running command + `Console` + `Stop` | GR-10 |
| Waiting card | amber line + tint, one primary + one outline action, "asked 12m ago" | GR-11 |
| Composer | raised box, labelled textarea, attach, queue hint, model selector, round send | GR-12 |
| Task panel | facts card, stages or artifacts, runs with total, limits | GR-13 |

## Done means

- Both themes checked: toggle and look at every state you touched.
- It works at 1440, 1024 and 375 px, with no horizontal scroll and the flex children `min-width: 0`.
- Keyboard: tab order follows the visual order, `:focus-visible` rings are visible, and Escape closes overlays.
- The checklist in `references/interface-guidelines.md` passes for the files you changed.
