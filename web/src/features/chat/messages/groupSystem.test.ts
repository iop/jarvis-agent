import type { MessageDto } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import type { FeedItem } from './groupRuns';
import { collapseRepeats, groupSystem, isSystemLine, systemLineText } from './groupSystem';

const message = (id: string, kind: string, body: object = { text: id }): MessageDto =>
  ({
    id,
    threadId: 'th-1',
    taskId: null,
    kind,
    createdAt: '2026-10-26T10:00:00.000Z',
    answer: null,
    answeredAt: null,
    body,
  }) as unknown as MessageDto;

const item = (m: MessageDto): FeedItem => ({ type: 'message', message: m });

/** `a` for a message, `[a,b]` for a system block. */
const shape = (items: FeedItem[]) =>
  groupSystem(items).map((entry) =>
    entry.type === 'system'
      ? `[${entry.messages.map((m) => m.id)}]`
      : entry.type === 'message'
        ? entry.message.id
        : 'run',
  );

describe('groupSystem (GR-22)', () => {
  it('merges neighbouring system lines and keeps the feed order', () => {
    const items = [
      item(message('j1', 'jarvis')),
      item(message('s1', 'system')),
      item(message('s2', 'system')),
      item(message('j2', 'jarvis')),
      item(message('s3', 'system')),
    ];
    expect(shape(items)).toEqual(['j1', '[s1,s2]', 'j2', '[s3]']);
  });

  it('treats CI and review owner notes as system lines, not the owner own text', () => {
    const ci = message('ci', 'owner', { text: 'lint failed', delivery: 'delivered', source: 'ci' });
    const own = message('me', 'owner', { text: 'hi', delivery: 'delivered', source: 'owner' });
    expect(isSystemLine(ci)).toBe(true);
    expect(isSystemLine(own)).toBe(false);
    expect(systemLineText(ci)).toBe('CI: lint failed');
    expect(shape([item(ci), item(message('s', 'system')), item(own)])).toEqual(['[ci,s]', 'me']);
  });

  it('does not merge across a fold or a card', () => {
    const run: FeedItem = { type: 'run', runId: 'r', durationMs: 1, messages: [] };
    expect(shape([item(message('a', 'system')), run, item(message('b', 'system'))])).toEqual([
      '[a]',
      'run',
      '[b]',
    ]);
    expect(
      shape([
        item(message('a', 'system')),
        item(message('q', 'question')),
        item(message('b', 'system')),
      ]),
    ).toEqual(['[a]', 'q', '[b]']);
  });
});

describe('collapseRepeats', () => {
  const at = (id: string, text: string, createdAt: string): MessageDto => ({
    ...message(id, 'system', { text }),
    createdAt,
  });

  it('merges identical neighbours into one entry with a count and the latest message', () => {
    const runs = collapseRepeats([
      at('a', 'Could not start the run: x', '2026-10-26T10:00:00.000Z'),
      at('b', 'Could not start the run: x', '2026-10-26T10:01:00.000Z'),
      at('c', 'Could not start the run: x', '2026-10-26T10:02:00.000Z'),
    ]);
    expect(runs.map((r) => [r.message.id, r.count])).toEqual([['c', 3]]);
  });

  it('keeps different lines and non-adjacent repeats apart', () => {
    const runs = collapseRepeats([
      at('a', 'same', '2026-10-26T10:00:00.000Z'),
      at('b', 'other', '2026-10-26T10:01:00.000Z'),
      at('c', 'same', '2026-10-26T10:02:00.000Z'),
    ]);
    expect(runs.map((r) => [r.message.id, r.count])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 1],
    ]);
  });
});
