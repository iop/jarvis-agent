import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Token-side contrast for GR-19 (WCAG 2.1 AA): text >= 4.5:1, indicators >= 3:1. Only solid hex pairs are
// checked here; translucent layers and the aurora need a browser.
const css = readFileSync('src/styles/tokens.css', 'utf8');

function block(selectorStart: string): Map<string, string> {
  const start = css.indexOf(selectorStart);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
  return new Map(
    [...body.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!.trim()]),
  );
}

function hex(
  value: string | undefined,
  token: string,
  vars?: Map<string, string>,
): [number, number, number] {
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(value ?? '');
  if (ref && vars) return hex(vars.get(ref[1]!), ref[1]!, vars);
  const m = /#([0-9a-f]{6})\b/i.exec(value ?? '');
  if (!m) throw new Error(`${token} has no hex colour: ${value}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const themes = {
  dark: block("\n:root,\n[data-theme='dark']"),
  light: block("\n[data-theme='light'] {"),
};

const TEXT_ON_WINDOW = [
  '--color-text-strong',
  '--color-text-1',
  '--color-text-2',
  '--color-text',
  '--color-text-muted',
  '--color-text-faint',
  '--color-live',
  '--color-wait',
  '--color-ok',
  '--color-bad',
];

describe.each(['dark', 'light'] as const)('tokens contrast, %s theme (GR-19)', (name) => {
  const t = themes[name];
  const get = (token: string) => hex(t.get(token), token, t);

  it.each(TEXT_ON_WINDOW)('%s is >= 4.5:1 on the window', (token) => {
    expect(ratio(get(token), get('--color-window'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(TEXT_ON_WINDOW.filter((k) => !/live|wait|ok|bad/.test(k)))(
    '%s is >= 4.5:1 on the page ground',
    (token) => {
      expect(ratio(get(token), get('--color-page'))).toBeGreaterThanOrEqual(4.5);
    },
  );

  // Status colours are indicators next to a label: >= 3:1 on the page ground.
  it.each(['--color-live', '--color-wait', '--color-ok', '--color-bad'])(
    '%s is >= 3:1 on the page ground',
    (token) => {
      expect(ratio(get(token), get('--color-page'))).toBeGreaterThanOrEqual(3);
    },
  );

  // GR-26: the chat background is the brightest ground in the app: its lightest gradient stop with all
  // three glows stacked on top (worst case) must keep text >= 4.5:1.
  it.each(['--color-text-1', '--color-text-muted', '--color-text-faint'])(
    '%s is >= 4.5:1 on the chat background at its brightest point',
    (token) => {
      const stops = [...(t.get('--chat-bg') ?? '').matchAll(/#[0-9a-f]{6}/gi)].map((m) =>
        hex(m[0], m[0]),
      );
      const base = stops.sort((a, b) => luminance(b) - luminance(a))[0]!;
      const worst = ['--chat-glow-1', '--chat-glow-2', '--chat-glow-3'].reduce((under, glow) => {
        const m = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(t.get(glow) ?? '');
        if (!m) throw new Error(`${glow} is not an rgb(r g b / a) value`);
        const a = Number(m[4]);
        return [1, 2, 3].map((i) => Number(m[i]) * a + under[i - 1]! * (1 - a)) as [
          number,
          number,
          number,
        ];
      }, base);
      expect(ratio(get(token), worst)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('input text is >= 4.5:1 on the input surface', () => {
    expect(ratio(get('--color-text-1'), get('--surface-input'))).toBeGreaterThanOrEqual(4.5);
  });

  it('text is >= 4.5:1 on the message bubble', () => {
    expect(ratio(get('--color-text-1'), get('--surface-bubble'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the primary button label is >= 4.5:1 on both ends of its gradient', () => {
    const stops = [...(t.get('--surface-primary') ?? '').matchAll(/#[0-9a-f]{6}/gi)].map(
      (m) => m[0],
    );
    expect(stops).toHaveLength(2);
    for (const stop of stops) {
      expect(ratio(get('--color-on-primary'), hex(stop, stop))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the primary button is the theme inverted: light stops in dark, dark stops in light', () => {
    const [stop] = [...(t.get('--surface-primary') ?? '').matchAll(/#[0-9a-f]{6}/gi)];
    const stopLum = luminance(hex(stop![0], 'stop'));
    const windowLum = luminance(get('--color-window'));
    expect(name === 'dark' ? stopLum > windowLum : stopLum < windowLum).toBe(true);
  });

  it('the strong border and focus indicators are >= 3:1 on the window', () => {
    expect(ratio(get('--color-border-strong'), get('--color-window'))).toBeGreaterThanOrEqual(3);
    expect(ratio(get('--color-focus'), get('--color-window'))).toBeGreaterThanOrEqual(3);
  });

  it.each([1, 2, 3, 4, 5, 6])('repo badge %i text is >= 4.5:1 on its tint', (n) => {
    expect(ratio(get(`--repo-${n}-fg`), get(`--repo-${n}-bg`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['live', 'wait', 'ok', 'bad'])('%s text is >= 4.5:1 on its status tint', (k) => {
    expect(ratio(get(`--color-${k}`), get(`--tint-${k}`))).toBeGreaterThanOrEqual(4.5);
  });

  it('neutral text is >= 4.5:1 on the idle tint', () => {
    expect(ratio(get('--color-text-muted'), get('--tint-idle'))).toBeGreaterThanOrEqual(4.5);
  });

  const stages = [...t.keys()].filter((k) => /^--stage-[a-z-]+$/.test(k) && !k.endsWith('-bg'));

  it('defines the twelve stage colours', () => {
    expect(stages).toHaveLength(12);
  });

  it.each(stages)('stage %s label is >= 4.5:1 on its stage background', (k) => {
    expect(ratio(get(k), get(`${k}-bg`))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('tokens themes', () => {
  it('declares the matching color-scheme for each theme', () => {
    expect(css).toMatch(/\[data-theme='dark'\]\s*\{\s*color-scheme: dark;/);
    expect(css).toMatch(/\[data-theme='light'\]\s*\{\s*color-scheme: light;/);
  });

  it('keeps dark as the default for an unthemed document', () => {
    expect(css).toMatch(/:root,\s*\[data-theme='dark'\]/);
  });

  it('the dark and light themes differ for every surface and text token', () => {
    const same = ['--color-page', '--color-window', '--color-text-1', '--color-text-strong'].filter(
      (k) => themes.dark.get(k) === themes.light.get(k),
    );
    expect(same).toEqual([]);
  });
});
