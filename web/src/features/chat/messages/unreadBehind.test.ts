import type { ActiveRunDto } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { unreadBehind } from './MessageItem';
import type { MessageOf } from './types';

const message = (createdAt: string, delivery: 'queued' | 'delivered' = 'delivered') =>
  ({
    id: 'm-1',
    threadId: 'th-1',
    taskId: 'T-1',
    kind: 'owner',
    createdAt,
    body: { text: 'also check the docs', delivery, source: 'owner' },
  }) as unknown as MessageOf<'owner'>;

const run = (subagent: ActiveRunDto['subagent']): ActiveRunDto => ({
  runId: 'r-1',
  role: 'worker',
  taskId: 'T-1',
  startedAt: '2026-12-03T10:00:00.000Z',
  note: null,
  tool: null,
  subagent,
});

const implementer = { name: 'implementer', startedAt: '2026-12-03T10:05:00.000Z' };

describe('unreadBehind', () => {
  it('names the subagent a message delivered after it started waits behind', () => {
    expect(unreadBehind(message('2026-12-03T10:06:00.000Z'), run(implementer))).toBe('implementer');
  });

  it('is null when the message came before the subagent started (the worker read it)', () => {
    expect(unreadBehind(message('2026-12-03T10:04:00.000Z'), run(implementer))).toBeNull();
  });

  it('is null with no subagent running, for a queued message, or for another task', () => {
    expect(unreadBehind(message('2026-12-03T10:06:00.000Z'), run(null))).toBeNull();
    expect(unreadBehind(message('2026-12-03T10:06:00.000Z', 'queued'), run(implementer))).toBeNull();
    expect(
      unreadBehind(message('2026-12-03T10:06:00.000Z'), { ...run(implementer), taskId: 'T-2' }),
    ).toBeNull();
    expect(unreadBehind(message('2026-12-03T10:06:00.000Z'), null)).toBeNull();
  });
});
