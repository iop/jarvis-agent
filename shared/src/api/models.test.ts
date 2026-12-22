import { describe, expect, it } from 'vitest';
import { ModelsDtoSchema, formatModelId, modelFamily, modelLabel } from './models.js';

describe('formatModelId', () => {
  it.each([
    ['claude-opus-5-5', 'Opus 5.5'],
    ['claude-fable-5-2', 'Fable 5.2'],
    ['claude-sonnet-5-5', 'Sonnet 5.5'],
    ['claude-haiku-4-5-20251001', 'Haiku 4.5'],
    ['claude-opus-5-5[1m]', 'Opus 5.5'],
    ['claude-3-5-sonnet-20241022', 'Sonnet 3.5'],
    ['claude-opus-5', 'Opus 5'],
    ['claude-opus', 'Opus'],
    ['CLAUDE-OPUS-5-5', 'Opus 5.5'],
  ])('%s is %s', (id, label) => {
    expect(formatModelId(id)).toBe(label);
  });

  it.each(['', 'claude', 'claude-5-5', '12345678'])('gives null for %j', (id) => {
    expect(formatModelId(id)).toBeNull();
  });
});

describe('modelFamily', () => {
  it('names the family', () => {
    expect(modelFamily('claude-haiku-4-5-20251001')).toBe('haiku');
    expect(modelFamily('claude-3-5-sonnet-20241022')).toBe('sonnet');
    expect(modelFamily('5-5')).toBeNull();
  });
});

describe('modelLabel', () => {
  it('uses the resolved version', () => {
    expect(modelLabel('opus', 'claude-opus-5-5')).toBe('Opus 5.5');
  });
  it('falls back to the capitalised alias', () => {
    expect(modelLabel('sonnet', null)).toBe('Sonnet');
    expect(modelLabel('sonnet', '12-34')).toBe('Sonnet');
  });
});

describe('ModelsDtoSchema', () => {
  it('accepts resolved and unresolved aliases and rejects unknown ones', () => {
    expect(
      ModelsDtoSchema.safeParse([
        { alias: 'opus', resolvedId: 'claude-opus-5-5', label: 'Opus 5.5' },
        { alias: 'haiku', resolvedId: null, label: 'Haiku' },
      ]).success,
    ).toBe(true);
    expect(
      ModelsDtoSchema.safeParse([{ alias: 'gpt', resolvedId: null, label: 'x' }]).success,
    ).toBe(false);
  });
});
