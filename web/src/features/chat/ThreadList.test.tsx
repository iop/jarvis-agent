import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadDto } from '@jarvis/shared';
import { FakeEventSource } from '../../test/FakeEventSource';
import { stubFetch } from '../../test/fakeFetch';
import { thread } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';
import { SETTLED_COLLAPSED_KEY, ThreadList } from './ThreadList';
import { threadStateLabel } from './threadFilters';

// The fixtures' threads are from 2026-10-26: keep "now" there, or a quiet chat without a task is Settled (GR-5).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-10-26T12:00:00.000Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const threads = [
  thread({ id: 'a', title: 'Older active', lastActivityAt: '2026-10-26T08:00:00.000Z' }),
  thread({ id: 'b', title: 'Newest active', lastActivityAt: '2026-10-26T11:00:00.000Z' }),
  thread({
    id: 'c',
    title: 'Needs me',
    waitingForOwner: true,
    stage: 'Spec Review',
    taskId: 'T-1',
    repo: 'acme/site',
    branch: 'jarvis/t-1',
    lastActivityAt: '2026-10-26T07:00:00.000Z',
  }),
  thread({ id: 'd', title: 'Finished', stage: 'Done', taskId: 'T-2', prNumber: 38 }),
];

function renderList(list: ThreadDto[], selectedId?: string) {
  const spy = stubFetch({ 'POST /api/threads/a/archive': { status: 204, body: null } });
  renderWithProviders(
    <ThreadList
      threads={list}
      loading={false}
      error={null}
      onRetry={() => {}}
      selectedId={selectedId}
    />,
  );
  FakeEventSource.current.open();
  return spy;
}

const region = () => screen.getByRole('region', { name: 'Threads' });
const titles = () =>
  within(region())
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-label') !== 'New thread')
    .map((link) => link.textContent ?? '');

beforeEach(() => window.localStorage.clear());

describe('thread list groups (GR-5)', () => {
  it('groups Waiting for you, Working and Settled with counts, newest first', async () => {
    const user = userEvent.setup();
    renderList(threads);
    expect(screen.getByRole('region', { name: 'Waiting for you' })).toHaveTextContent('1');
    const working = screen.getByRole('region', { name: 'Working' });
    expect(working).toHaveTextContent('2');
    const rows = within(working).getAllByRole('link');
    expect(rows[0]).toHaveTextContent('Newest active');
    expect(rows[1]).toHaveTextContent('Older active');

    // Settled is collapsed until opened.
    expect(screen.queryByText('Finished')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Settled/ }));
    expect(screen.getByText('Finished')).toBeInTheDocument();
  });

  it('stores the Settled state when it is toggled', async () => {
    const user = userEvent.setup();
    renderList(threads);
    await user.click(screen.getByRole('button', { name: /Settled/ }));
    expect(window.localStorage.getItem(SETTLED_COLLAPSED_KEY)).toBe('0');
  });

  it('starts expanded when the stored state says so, and collapses again', async () => {
    window.localStorage.setItem(SETTLED_COLLAPSED_KEY, '0');
    const user = userEvent.setup();
    renderList(threads);
    expect(screen.getByText('Finished')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Settled/ }));
    expect(screen.queryByText('Finished')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(SETTLED_COLLAPSED_KEY)).toBe('1');
  });

  it('hides an empty Waiting for you group', () => {
    renderList([threads[0]!]);
    expect(screen.queryByRole('region', { name: 'Waiting for you' })).not.toBeInTheDocument();
  });

  it('shows Archived as one flat list', async () => {
    const user = userEvent.setup();
    renderList([...threads, thread({ id: 'e', title: 'Put away', archived: true })]);
    await user.click(screen.getByRole('button', { name: 'Filter threads' }));
    await user.click(screen.getByRole('button', { name: 'Archived' }));
    expect(titles()).toHaveLength(1);
    expect(titles()[0]).toContain('Put away');
    expect(screen.queryByRole('region', { name: 'Working' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unarchive Put away' })).toBeInTheDocument();
  });
});

describe('thread rows (GR-6)', () => {
  it('shows repo, title with a tooltip, branch and the state label', () => {
    renderList(threads, 'c');
    const row = screen.getByRole('link', { name: /Needs me/ });
    expect(row).toHaveTextContent('acme/site');
    expect(row).toHaveTextContent('jarvis/t-1');
    expect(row).toHaveTextContent('Approve spec');
    expect(within(row).getByText('Needs me')).toHaveAttribute('title', 'Needs me');
    expect(row).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Newest active/ })).not.toHaveAttribute('aria-current');
  });

  it('says No repo for a thread without one', () => {
    renderList([threads[1]!]);
    expect(screen.getByRole('link', { name: /Newest active/ })).toHaveTextContent('No repo');
  });

  it('derives the state label from the thread', () => {
    expect(threadStateLabel(thread({ stage: 'Done', prNumber: 38 }))).toBe('PR #38 merged');
    expect(threadStateLabel(thread({ stage: 'Implementing' }))).toBe('Implementing');
    expect(threadStateLabel(thread({ stage: 'PR Open', prNumber: 5 }))).toBe('PR #5 open');
    expect(threadStateLabel(thread({ stage: 'Implementing', waitingForOwner: true }))).toBe(
      'Waiting',
    );
    expect(threadStateLabel(thread())).toBeNull();
  });

  it('names what a waiting thread needs (GR-22)', () => {
    expect(threadStateLabel(thread({ stage: 'Spec Review', waitingForOwner: true }))).toBe(
      'Approve spec',
    );
    expect(threadStateLabel(thread({ stage: 'Blocked', waitingForOwner: true }))).toBe('Question');
    expect(threadStateLabel(thread({ stage: null, waitingForOwner: true }))).toBe('Waiting');
  });

  it('archives a thread from its row', async () => {
    const user = userEvent.setup();
    const spy = renderList(threads);
    await user.click(screen.getByRole('button', { name: 'Archive Older active' }));
    const posted = spy.mock.calls.filter(
      ([url, init]) => String(url) === '/api/threads/a/archive' && init?.method === 'POST',
    );
    expect(posted).toHaveLength(1);
  });
});

describe('search and filters (GR-4)', () => {
  it('searches title, task ID and repo', async () => {
    const user = userEvent.setup();
    renderList(threads);
    const search = screen.getByRole('searchbox', { name: 'Search threads' });
    await user.type(search, 'acme');
    expect(titles()).toHaveLength(1);
    await user.clear(search);
    await user.type(search, 't-2');
    expect(titles()).toHaveLength(1);
    // A search opens Settled so the match is visible.
    expect(titles()[0]).toContain('Finished');
    await user.clear(search);
    await user.type(search, 'newest');
    expect(titles()[0]).toContain('Newest active');
  });

  it('keeps the filters behind a button', async () => {
    const user = userEvent.setup();
    renderList(threads);
    expect(screen.queryByRole('button', { name: 'Waiting for me' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filter threads' }));
    await user.click(screen.getByRole('button', { name: 'Waiting for me' }));
    expect(titles()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(titles()[0]).toContain('Finished');
    await user.click(screen.getByRole('button', { name: 'Active' }));
    expect(titles()).toHaveLength(3);
  });

  it('shows an empty state', () => {
    renderList([]);
    expect(screen.getByText(/No threads yet/)).toBeInTheDocument();
  });
});

describe('settled group behaviour (GR-5)', () => {
  const finished = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      thread({
        id: `s${i}`,
        title: `Settled ${i}`,
        stage: 'Done',
        lastActivityAt: new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString(),
      }),
    );

  it('exposes the collapsed state through aria-expanded and toggles by keyboard', async () => {
    const user = userEvent.setup();
    renderList(threads);
    const toggle = screen.getByRole('button', { name: /Settled/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows 30 settled threads and pages the rest with Show N more', async () => {
    window.localStorage.setItem(SETTLED_COLLAPSED_KEY, '0');
    const user = userEvent.setup();
    renderList(finished(75));
    const settled = screen.getByRole('region', { name: 'Settled' });
    expect(settled).toHaveTextContent('75');
    expect(within(settled).getAllByRole('link')).toHaveLength(30);
    await user.click(screen.getByRole('button', { name: 'Show 30 more' }));
    expect(within(settled).getAllByRole('link')).toHaveLength(60);
    await user.click(screen.getByRole('button', { name: 'Show 15 more' }));
    expect(within(settled).getAllByRole('link')).toHaveLength(75);
    expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument();
  });

  it('keeps hundreds of settled threads collapsed and out of the DOM', () => {
    renderList(finished(300));
    expect(screen.getByRole('region', { name: 'Settled' })).toHaveTextContent('300');
    expect(screen.queryAllByRole('link', { name: /Settled \d/ })).toHaveLength(0);
  });

  it('opens Settled while a filter is active even if it is stored collapsed', async () => {
    const user = userEvent.setup();
    renderList(threads);
    await user.click(screen.getByRole('button', { name: 'Filter threads' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Finished')).toBeInTheDocument();
  });
});

describe('row accessibility and edge cases (GR-6, GR-19)', () => {
  it('reaches the archive button by keyboard, named per thread', async () => {
    const user = userEvent.setup();
    renderList([thread({ id: 'a', title: 'Only one' })]);
    await user.tab(); // search
    await user.tab(); // filter
    await user.tab(); // new thread
    await user.tab(); // row link
    await user.tab(); // archive
    expect(screen.getByRole('button', { name: 'Archive Only one' })).toHaveFocus();
  });

  it('keeps the full title in the tooltip when it is long', () => {
    const long =
      'A very long thread title that the row will truncate with an ellipsis in the sidebar';
    renderList([thread({ id: 'a', title: long })]);
    expect(screen.getByText(long)).toHaveAttribute('title', long);
  });

  it('shows no branch and no state for an idle thread without a task', () => {
    renderList([thread({ id: 'a', title: 'Chat only' })]);
    const row = screen.getByRole('link', { name: /Chat only/ });
    expect(row).toHaveTextContent('No repo');
    expect(row).not.toHaveTextContent('jarvis/');
  });

  it('shows On hold and PR labels on rows', () => {
    renderList([
      thread({ id: 'h', title: 'Held one', held: true, stage: 'Implementing' }),
      thread({ id: 'p', title: 'Open PR', stage: 'PR Open', prNumber: 12 }),
    ]);
    expect(screen.getByRole('link', { name: /Held one/ })).toHaveTextContent('On hold');
    expect(screen.getByRole('link', { name: /Open PR/ })).toHaveTextContent('PR #12 open');
  });

  it('shows a no-match state when the search finds nothing', async () => {
    const user = userEvent.setup();
    renderList(threads);
    await user.type(screen.getByRole('searchbox', { name: 'Search threads' }), 'zzzz');
    expect(screen.getByText(/No threads match/)).toBeInTheDocument();
    expect(titles()).toHaveLength(0);
  });

  it('shows the active filter and clears it', async () => {
    const user = userEvent.setup();
    renderList(threads);
    await user.click(screen.getByRole('button', { name: 'Filter threads' }));
    await user.click(screen.getByRole('button', { name: 'Waiting for me' }));
    expect(screen.getByRole('button', { name: 'Waiting for me' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(titles()).toHaveLength(3);
  });
});
