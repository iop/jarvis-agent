import type { CSSProperties } from 'react';

const TINT_COUNT = 6;

/** Stable tint index (1..6) for a repo name: the same name always gets the same pair (GR-18). */
export function repoTintIndex(repo: string): number {
  let hash = 0;
  for (const char of repo) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return (hash % TINT_COUNT) + 1;
}

/** Inline colours for a repo badge, from the `--repo-N-bg/fg` token pairs. */
export function repoBadgeStyle(repo: string): CSSProperties {
  const n = repoTintIndex(repo);
  return { background: `var(--repo-${n}-bg)`, color: `var(--repo-${n}-fg)` };
}
