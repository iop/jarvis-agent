import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Source audits for the Graphite redesign: GR-16 (colour means status only, tokens are the one source of
// colour) and GR-14 (restyle without legacy tokens). They read the files from disk.
const tokensCss = readFileSync('src/styles/tokens.css', 'utf8');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const sources = walk('src').filter((f) => /\.(css|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
const moduleCss = sources.filter((f) => f.endsWith('.module.css'));

function block(selectorStart: string): Map<string, string> {
  const start = tokensCss.indexOf(selectorStart);
  const body = tokensCss.slice(tokensCss.indexOf('{', start) + 1, tokensCss.indexOf('\n}', start));
  return new Map(
    [...body.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!.trim()]),
  );
}

const themes = {
  dark: block("\n:root,\n[data-theme='dark']"),
  light: block("\n[data-theme='light'] {"),
};

// Tokens that existed before Graphite and were removed from tokens.css.
const LEGACY_TOKENS = [
  '--color-accent',
  '--color-accent-contrast',
  '--color-accent-hover',
  '--color-accent-subtle',
  '--color-ambient-1',
  '--color-ambient-2',
  '--color-ambient-3',
  '--color-bg',
  '--color-danger',
  '--color-danger-bg',
  '--color-glow',
  '--color-glow-soft',
  '--color-info',
  '--color-info-bg',
  '--color-selection',
  '--color-success',
  '--color-success-bg',
  '--color-surface',
  '--color-surface-hover',
  '--color-surface-muted',
  '--color-surface-raised',
  '--color-surface-solid',
  '--color-warning',
  '--color-warning-bg',
  '--glass-blur',
  '--glass-edge',
  '--glass-highlight',
  '--nav-width',
  '--radius-lg',
  '--radius-md',
  '--radius-sm',
  '--ring',
];

describe('legacy tokens are gone (GR-14, GR-16)', () => {
  it('finds source files to audit', () => {
    expect(moduleCss.length).toBeGreaterThan(20);
    expect(sources.some((f) => f.endsWith('.tsx'))).toBe(true);
  });

  it.each(LEGACY_TOKENS)('%s is not referenced in any css or tsx file', (token) => {
    const re = new RegExp(`${token}(?![a-z0-9-])`);
    const offenders = sources.filter((f) => re.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it.each(['--glass-', '--ambient-'])('no %s* token is referenced anywhere', (prefix) => {
    const offenders = sources.filter((f) => readFileSync(f, 'utf8').includes(prefix));
    expect(offenders).toEqual([]);
  });

  // Real bug: --color-border was removed from tokens.css but --shadow-dialog still uses it, so the dialog
  // outline is dropped. Remove `.fails` once the token is replaced (e.g. by --color-line-2).
  it('every var(--token) used in css resolves to a defined custom property', () => {
    const cssFiles = sources.filter((f) => f.endsWith('.css'));
    const text = cssFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
    const defined = new Set([...text.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]!));
    const used = new Set([...text.matchAll(/var\(\s*(--[a-z0-9-]+)\s*[,)]/g)].map((m) => m[1]!));
    expect([...used].filter((t) => !defined.has(t))).toEqual([]);
  });
});

describe('colour literals live only in tokens.css (GR-16)', () => {
  const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(/;

  it('has no hex, rgb or hsl literal in any .module.css', () => {
    const offenders = moduleCss.filter((f) => LITERAL.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe.each(['dark', 'light'] as const)('status colours in the %s theme (GR-16)', (theme) => {
  const t = themes[theme];
  const STATUS = ['--color-live', '--color-wait', '--color-ok', '--color-bad'];
  const statusValues = STATUS.map((k) => t.get(k));
  const stages = [...t.keys()].filter((k) => /^--stage-[a-z-]+$/.test(k) && !k.endsWith('-bg'));
  const IDLE_STAGES = ['--stage-intake', '--stage-cancelled'];
  const coloured = stages.filter((k) => !IDLE_STAGES.includes(k));

  it('defines the four status colours as solid values', () => {
    expect(statusValues.every((v) => /^#[0-9a-f]{6}$/i.test(v ?? ''))).toBe(true);
  });

  it.each(coloured)('%s equals one of live, wait, ok or bad', (k) => {
    expect(statusValues).toContain(t.get(k));
  });

  it.each(stages)('%s background is one of the status tints', (k) => {
    const tints = ['live', 'wait', 'ok', 'bad', 'idle'].map((n) => `var(--tint-${n})`);
    expect(tints).toContain(t.get(`${k}-bg`));
  });

  it('keeps idle stages on the idle tint', () => {
    expect(IDLE_STAGES.map((k) => t.get(`${k}-bg`))).toEqual([
      'var(--tint-idle)',
      'var(--tint-idle)',
    ]);
  });

  // The idle family has no named token: intake and cancelled use their own greys, so they are not tied to
  // the neutral text tokens. Remove `.fails` if they are aliased to --color-text-muted/faint.
  it('idle stages use a neutral text token colour', () => {
    const neutral = [
      '--color-text-1',
      '--color-text-2',
      '--color-text-muted',
      '--color-text-faint',
    ].map((n) => t.get(n));
    expect(IDLE_STAGES.map((k) => t.get(k)).filter((v) => !neutral.includes(v))).toEqual([]);
  });

  it.each(['--tint-live', '--tint-wait', '--tint-ok', '--tint-bad', '--tint-idle'])(
    'defines %s',
    (k) => {
      expect(t.has(k)).toBe(true);
    },
  );
});
