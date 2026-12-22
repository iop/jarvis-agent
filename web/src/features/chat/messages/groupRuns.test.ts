import type { MessageDto } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { groupRuns, type RunSpan } from './groupRuns';

const T0 = Date.parse('2026-10-26T10:00:00.000Z');
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

const message = (id: string, kind: string, seconds: number): MessageDto =>
  ({
    id,
    threadId: 'th-1',
    taskId: null,
    kind,
    createdAt: at(seconds),
    answer: null,
    answeredAt: null,
    body: { text: id },
  }) as unknown as MessageDto;

const span = (id: string, start: number, end: number | null, role = 'dispatcher'): RunSpan => ({
  id,
  role,
  startedAt: at(start),
  endedAt: end === null ? null : at(end),
});

/** Compact view: `a` for a message, `[r1: a,b]` for a fold. */
const shape = (messages: MessageDto[], runs: RunSpan[]) =>
  groupRuns(messages, runs).map((item) =>
    item.type === 'message'
      ? item.message.id
      : `[${item.runId}: ${item.messages.map((m) => m.id)}]`,
  );

describe('groupRuns', () => {
  it('folds earlier Jarvis messages of a finished run and keeps the last text visible', () => {
    const messages = [message('a', 'jarvis', 5), message('b', 'jarvis', 30)];
    expect(shape(messages, [span('r1', 0, 41)])).toEqual(['[r1: a]', 'b']);
  });

  it('reports the run duration as endedAt minus startedAt', () => {
    const [fold] = groupRuns(
      [message('a', 'jarvis', 5), message('b', 'jarvis', 6)],
      [span('r1', 0, 41)],
    );
    expect(fold).toMatchObject({ type: 'run', durationMs: 41_000 });
  });

  it('includes messages exactly at the run start and end', () => {
    const messages = [
      message('a', 'system', 0),
      message('b', 'system', 41),
      message('c', 'jarvis', 41),
    ];
    expect(shape(messages, [span('r1', 0, 41)])).toEqual(['[r1: a,b]', 'c']);
  });

  it('leaves messages outside every run in the feed', () => {
    const messages = [
      message('a', 'jarvis', -1),
      message('b', 'jarvis', 10),
      message('c', 'jarvis', 20),
      message('d', 'jarvis', 42),
    ];
    expect(shape(messages, [span('r1', 0, 41)])).toEqual(['a', '[r1: b]', 'c', 'd']);
  });

  it('does not fold a run that has not finished', () => {
    const messages = [message('a', 'jarvis', 5), message('b', 'jarvis', 6)];
    expect(shape(messages, [span('r1', 0, null)])).toEqual(['a', 'b']);
  });

  it('ignores worker runs', () => {
    const messages = [message('a', 'jarvis', 5), message('b', 'jarvis', 6)];
    expect(shape(messages, [span('r1', 0, 41, 'worker')])).toEqual(['a', 'b']);
  });

  it('does not fold anything when the run holds only one Jarvis text', () => {
    expect(shape([message('a', 'jarvis', 5)], [span('r1', 0, 41)])).toEqual(['a']);
  });

  it('folds only what comes before the last Jarvis text and leaves later lines in place', () => {
    const messages = [
      message('a', 'system', 5),
      message('b', 'jarvis', 10),
      message('c', 'system', 20),
    ];
    expect(shape(messages, [span('r1', 0, 41)])).toEqual(['[r1: a]', 'b', 'c']);
  });

  it('never folds owner messages or cards inside the window', () => {
    const kinds = ['owner', 'status', 'decision', 'question', 'permission', 'result'];
    const messages = [
      message('x', 'jarvis', 1),
      ...kinds.map((kind, index) => message(kind, kind, 2 + index)),
      message('y', 'jarvis', 30),
    ];
    expect(shape(messages, [span('r1', 0, 41)])).toEqual(['[r1: x]', ...kinds, 'y']);
  });

  it('builds one fold per finished run', () => {
    const messages = [
      message('a', 'jarvis', 1),
      message('b', 'jarvis', 2),
      message('c', 'jarvis', 101),
      message('d', 'jarvis', 102),
    ];
    const runs = [span('r1', 0, 10), span('r2', 100, 110)];
    expect(shape(messages, runs)).toEqual(['[r1: a]', 'b', '[r2: c]', 'd']);
  });

  it('keeps the order when a card splits a run: one fold per contiguous block', () => {
    const messages = [
      message('a', 'jarvis', 1),
      message('card', 'decision', 2),
      message('b', 'jarvis', 3),
      message('c', 'jarvis', 4),
    ];
    expect(shape(messages, [span('r1', 0, 10)])).toEqual(['[r1: a]', 'card', '[r1: b]', 'c']);
  });

  it('returns the messages untouched with no runs', () => {
    expect(shape([message('a', 'jarvis', 1)], [])).toEqual(['a']);
  });
});
