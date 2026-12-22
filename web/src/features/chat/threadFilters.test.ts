import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { thread } from '../../test/fixtures';
import {
  groupThreads,
  matchesSearch,
  sortNewestFirst,
  threadGroup,
  threadStateLabel,
} from './threadFilters';

// The fixtures' threads are from 2026-10-26: keep "now" there, or a quiet chat without a task is Settled (GR-5).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-10-26T12:00:00.000Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('threadGroup (GR-5)', () => {
  it('puts a thread waiting for the owner first, whatever its stage', () => {
    expect(threadGroup(thread({ waitingForOwner: true, stage: 'Done' }))).toBe('waiting');
    expect(threadGroup(thread({ waitingForOwner: true, stage: null }))).toBe('waiting');
  });

  it.each(['Done', 'Failed', 'Cancelled'] as const)('settles a %s task', (stage) => {
    expect(threadGroup(thread({ stage }))).toBe('settled');
  });

  it.each(['Spec Review', 'Implementing', 'PR Open'] as const)(
    'keeps a %s task working',
    (stage) => {
      expect(threadGroup(thread({ stage }))).toBe('working');
    },
  );

  it('keeps a thread without a task working for a day after its last activity, or while a run is live', () => {
    const quiet = thread({ stage: null, lastActivityAt: '2026-10-25T08:00:00.000Z' });
    expect(threadGroup(thread({ stage: null }))).toBe('working');
    expect(threadGroup(quiet)).toBe('settled');
    expect(threadGroup({ ...quiet, working: true })).toBe('working');
  });
});

describe('sortNewestFirst and groupThreads (GR-5)', () => {
  const old = thread({ id: 'old', lastActivityAt: '2026-10-26T08:00:00.000Z' });
  const mid = thread({ id: 'mid', lastActivityAt: '2026-10-26T09:00:00.000Z' });
  const fresh = thread({ id: 'fresh', lastActivityAt: '2026-10-26T10:00:00.000Z' });

  it('sorts newest activity first without mutating the input', () => {
    const input = [old, fresh, mid];
    expect(sortNewestFirst(input).map((t) => t.id)).toEqual(['fresh', 'mid', 'old']);
    expect(input.map((t) => t.id)).toEqual(['old', 'fresh', 'mid']);
  });

  it('keeps the input order for equal timestamps', () => {
    const a = thread({ id: 'a', lastActivityAt: '2026-10-26T08:00:00.000Z' });
    const b = thread({ id: 'b', lastActivityAt: '2026-10-26T08:00:00.000Z' });
    expect(sortNewestFirst([a, b]).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('returns the three groups in order with labels, each newest first', () => {
    const groups = groupThreads([
      old,
      thread({ id: 'w', waitingForOwner: true }),
      thread({ id: 's', stage: 'Done' }),
      fresh,
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Waiting for you', 'Working', 'Settled']);
    expect(groups[1]!.threads.map((t) => t.id)).toEqual(['fresh', 'old']);
    expect(groups[0]!.threads.map((t) => t.id)).toEqual(['w']);
    expect(groups[2]!.threads.map((t) => t.id)).toEqual(['s']);
  });

  it('returns empty groups for no threads', () => {
    expect(groupThreads([]).map((g) => g.threads.length)).toEqual([0, 0, 0]);
  });
});

describe('matchesSearch (GR-4)', () => {
  const t = thread({ title: 'Fix Login Bug', taskId: 'T-42', repo: 'Acme/Site' });

  it('keeps everything for an empty or blank query', () => {
    expect(matchesSearch(t, '')).toBe(true);
    expect(matchesSearch(t, '   ')).toBe(true);
  });

  it('matches the title, task ID and repo case-insensitively', () => {
    expect(matchesSearch(t, 'login')).toBe(true);
    expect(matchesSearch(t, 't-42')).toBe(true);
    expect(matchesSearch(t, 'ACME/site')).toBe(true);
  });

  it('trims the query', () => {
    expect(matchesSearch(t, '  login  ')).toBe(true);
  });

  it('does not match other text, and copes with a missing task ID and repo', () => {
    expect(matchesSearch(t, 'nothing')).toBe(false);
    expect(matchesSearch(thread({ title: 'Plain' }), 't-42')).toBe(false);
  });
});

describe('threadStateLabel (GR-6)', () => {
  it('says On hold before anything else', () => {
    expect(
      threadStateLabel(thread({ held: true, waitingForOwner: true, stage: 'Spec Review' })),
    ).toBe('On hold');
  });

  it('says Approve spec for a spec waiting on the owner', () => {
    expect(threadStateLabel(thread({ waitingForOwner: true, stage: 'Spec Review' }))).toBe(
      'Approve spec',
    );
  });

  it('says Question for a blocked task and Waiting for any other wait (GR-22)', () => {
    expect(threadStateLabel(thread({ waitingForOwner: true, stage: 'Blocked' }))).toBe('Question');
    expect(threadStateLabel(thread({ waitingForOwner: true, stage: 'PR Open' }))).toBe('Waiting');
  });

  it('says Working for a working thread without a task, and nothing when idle', () => {
    expect(threadStateLabel(thread({ working: true }))).toBe('Working');
    expect(threadStateLabel(thread())).toBeNull();
  });

  it('labels an open PR with its number, Thinking while working, and PR open without a number', () => {
    expect(threadStateLabel(thread({ stage: 'PR Open', prNumber: 7 }))).toBe('PR #7 open');
    expect(threadStateLabel(thread({ stage: 'PR Open', prNumber: 7, working: true }))).toBe(
      'Thinking',
    );
    expect(threadStateLabel(thread({ stage: 'PR Open' }))).toBe('PR open');
  });

  it('labels a done task with its merged PR, or Done', () => {
    expect(threadStateLabel(thread({ stage: 'Done', prNumber: 9 }))).toBe('PR #9 merged');
    expect(threadStateLabel(thread({ stage: 'Done' }))).toBe('Done');
  });

  it('uses the stage name otherwise', () => {
    expect(threadStateLabel(thread({ stage: 'Failed' }))).toBe('Failed');
    expect(threadStateLabel(thread({ stage: 'Implementing' }))).toBe('Implementing');
  });
});
