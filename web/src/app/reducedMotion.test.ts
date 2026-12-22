import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom cannot animate, so check that each animated surface has a reduced-motion block that stops it.
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf8');

function reducedBlock(css: string): string {
  const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
  return start === -1 ? '' : css.slice(start);
}

describe('reduced motion (GR-15 a11y)', () => {
  it.each([
    ['the chat background glow', 'Shell.module.css'],
    ['the connection pulse', 'ConnectionIndicator.module.css'],
    ['the spinner', '../components/Loading.module.css'],
  ])('stops the animation of %s', (_name, file) => {
    expect(reducedBlock(read(file))).toMatch(/animation:\s*none/);
  });
});
