import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The inline script in index.html runs before first paint (GR-15). Evaluate it as the browser would.
const html = readFileSync('index.html', 'utf8');
const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

function runScript() {
  new Function(script)();
}

function stubOs(light: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: light && q.includes('light') }));
}

describe('index.html pre-paint theme script', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is present inline in the head', () => {
    expect(script).toContain('jarvis.theme');
  });

  it('applies the stored theme over the OS preference', () => {
    stubOs(true);
    window.localStorage.setItem('jarvis.theme', 'dark');
    runScript();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('applies a stored light theme when the OS is dark', () => {
    stubOs(false);
    window.localStorage.setItem('jarvis.theme', 'light');
    runScript();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('follows a light OS preference when nothing is stored', () => {
    stubOs(true);
    runScript();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('defaults to dark when the OS is dark and nothing is stored', () => {
    stubOs(false);
    runScript();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('ignores an invalid stored value', () => {
    stubOs(true);
    window.localStorage.setItem('jarvis.theme', 'purple');
    runScript();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('still sets a theme when storage throws', () => {
    stubOs(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    runScript();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('defaults to dark without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    runScript();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('runs before the app bundle so the first paint is themed', () => {
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('type="module"'));
  });

  it('declares both colour schemes to the browser', () => {
    expect(html).toContain('<meta name="color-scheme" content="dark light" />');
  });
});
