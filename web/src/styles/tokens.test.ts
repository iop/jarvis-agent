import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles/tokens.css', 'utf8');

function tokensOf(selectorStart: string): Set<string> {
  const start = css.indexOf(selectorStart);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
  return new Set([...body.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]!));
}

const COLOUR_GROUPS = /^--(color|surface|stage|tint|repo|chat|shadow|glow)/;

describe('tokens.css', () => {
  const dark = tokensOf("\n:root,\n[data-theme='dark']");
  const light = tokensOf("\n[data-theme='light'] {");

  it('defines every colour token in both themes (GR-15)', () => {
    const colour = [...dark].filter((t) => COLOUR_GROUPS.test(t));
    expect(colour.length).toBeGreaterThan(60);
    expect(colour.filter((t) => !light.has(t))).toEqual([]);
    expect([...light].filter((t) => !dark.has(t))).toEqual([]);
  });

  it('has the depth, chat-background and repo-badge tokens', () => {
    for (const t of [
      '--shadow-card',
      '--shadow-input',
      '--shadow-selected',
      '--chat-bg',
      '--chat-glow-1',
      '--chat-glow-3',
      '--repo-1-bg',
      '--repo-6-fg',
    ]) {
      expect(dark.has(t), t).toBe(true);
      expect(light.has(t), t).toBe(true);
    }
  });
});
