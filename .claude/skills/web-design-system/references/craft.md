# Craft — keeping Graphite intentional

Ideas adapted from Anthropic's `frontend-design` skill (<https://github.com/anthropics/skills>,
Apache-2.0), narrowed to an existing product with a fixed design system. In this project the spec and
the canvas are the brief, and an explicit visual direction there always wins over taste.

## Work in two passes
1. **Plan.** Before writing CSS, write three to six lines: which tokens the change uses, the layout as a tiny
   ASCII sketch, and which `GR-*` requirements it serves. Compare it with the canvas artboard. Rework any
   part that looks generic rather than like Graphite.
2. **Build, then critique.** Run the app (`pnpm --filter @jarvis/web dev`), look at both themes at 1440 and
   375 px, and fix what looks off before reporting. Before you finish, remove one accessory you added: an
   extra border, label, icon or shadow.

## What makes it Graphite
- Density with air: 13 px interface text, generous gaps between groups, little chrome inside groups.
- Hierarchy comes from weight, size and the muted text colour, not from boxes inside boxes.
- One raised layer per region. A card inside a card is a smell; use a divider or spacing instead.
- Colour is a signal. If something is coloured, it should say working, waiting, done or failed.
- Motion is ambient (the aurora, the dots) or causal (a spinner because work runs). There is no decorative
  hover on every card and no fade-slide on every block.

## Template chrome to avoid
- Tracked ALL-CAPS eyebrows above every section, `01 / 02 / 03` markers that are not a real sequence, and
  `→` on every link.
- KPI tiles with a big number, a tiny label and a gradient accent everywhere. Overview uses them once, and
  nowhere else.
- Identical rounded cards with grey shadows as the only layout idea.
- A brand accent leaking into neutral controls. The primary action is the inverted theme colour.
- An accent on one word of a heading. Emoji as icons.

## Writing in the interface
- Plain verbs and sentence case: `Approve`, `Request changes`, `Open task`.
- State what is happening and what is next: `Waiting on 4 subagents`, `Opens after review`.
- An error says what to do next and never apologises.
