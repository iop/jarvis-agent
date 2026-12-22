import { describe, expect, it } from 'vitest';
import { repoBadgeStyle, repoTintIndex } from './repoBadge';

describe('repoBadge', () => {
  it('gives the same repo the same tint every time', () => {
    expect(repoTintIndex('jarvis')).toBe(repoTintIndex('jarvis'));
    expect(repoBadgeStyle('jarvis')).toEqual(repoBadgeStyle('jarvis'));
  });

  it('stays within the six token pairs', () => {
    for (const repo of ['a', 'jarvis', 'acme/web', 'long-repo-name-123', '']) {
      const n = repoTintIndex(repo);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
    }
  });

  it('spreads different repos over several tints', () => {
    const tints = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(repoTintIndex));
    expect(tints.size).toBeGreaterThan(1);
  });

  it('references the repo token pair', () => {
    const n = repoTintIndex('jarvis');
    expect(repoBadgeStyle('jarvis')).toEqual({
      background: `var(--repo-${n}-bg)`,
      color: `var(--repo-${n}-fg)`,
    });
  });
  it('pins known names to known tints so a hash change is noticed', () => {
    expect(['jarvis', 'acme/web', 'a', 'b'].map(repoTintIndex)).toEqual([2, 4, 2, 3]);
  });

  it('gives an empty repo name the first tint', () => {
    expect(repoTintIndex('')).toBe(1);
    expect(repoBadgeStyle('')).toEqual({ background: 'var(--repo-1-bg)', color: 'var(--repo-1-fg)' });
  });

  it('does not depend on call order', () => {
    const first = repoTintIndex('alpha');
    repoTintIndex('beta');
    repoTintIndex('gamma');
    expect(repoTintIndex('alpha')).toBe(first);
  });

  it('uses every one of the six tints across a set of repo names', () => {
    const names = Array.from({ length: 60 }, (_, i) => `repo-${i}`);
    const tints = new Set(names.map(repoTintIndex));
    expect([...tints].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('treats names that differ only by case as different repos', () => {
    const names = ['Jarvis', 'jarvis', 'JARVIS', 'jArViS'];
    expect(new Set(names.map(repoTintIndex)).size).toBeGreaterThan(1);
  });

  it('handles non-ASCII names within range', () => {
    const n = repoTintIndex('репо-🚀');
    expect(Number.isInteger(n)).toBe(true);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(6);
  });

  it('only styles background and colour', () => {
    expect(Object.keys(repoBadgeStyle('jarvis')).sort()).toEqual(['background', 'color']);
  });
});
