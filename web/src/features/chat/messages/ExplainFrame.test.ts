import { describe, expect, it } from 'vitest';
import { replyOf } from './ExplainFrame';

const reply = (markdown: unknown, extra: Record<string, unknown> = {}) => ({
  source: 'jarvis-explain',
  message: { type: 'visual-explainer:response', markdown, ...extra },
});

describe('replyOf', () => {
  it('takes the markdown of a reply from an explain page', () => {
    expect(replyOf(reply('  ## Answers\n- retention: 30 days  '))).toBe(
      '## Answers\n- retention: 30 days',
    );
  });

  it.each([
    ['another source', { source: 'other', message: reply('x').message }],
    ['another message type', { source: 'jarvis-explain', message: { type: 'x', markdown: 'a' } }],
    ['no markdown', reply(undefined)],
    ['a number', reply(7)],
    ['an empty reply', reply('   ')],
    ['a reply that is far too long', reply('a'.repeat(20_001))],
    ['a string', 'jarvis-explain'],
    ['null', null],
  ])('ignores %s', (_name, data) => {
    expect(replyOf(data)).toBeNull();
  });
});
