import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test/fakeFetch';
import { overview, thread } from '../test/fixtures';
import { renderApp } from '../test/renderWithProviders';
import { SIDEBAR_COLLAPSED_KEY } from './Sidebar';

// The fixtures' threads are from 2026-10-26: keep "now" there, or a quiet chat without a task is Settled (GR-5).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-10-26T12:00:00.000Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const connections = { billingEnvDetected: false, claudeSubscription: true, connections: [] };

/** A phone: `(max-width: 719px)` matches; a listener is kept so a test can cross the breakpoint. */
function phone() {
  let matches = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('max-width: 719px') ? matches : false,
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })),
  );
  return {
    resize(next: boolean) {
      matches = next;
      act(() => listeners.forEach((listener) => listener()));
    },
  };
}

function routes(threads = [thread({ id: 'a', title: 'First thread' })]) {
  return stubFetch({
    'GET /api/overview': overview(),
    'GET /api/threads': threads,
    'GET /api/connections': connections,
  });
}

describe('Shell on a phone', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows a top bar instead of the sidebar, with the page title and no collapse toggle', async () => {
    phone();
    routes();
    renderApp({ route: '/tasks' });
    const menu = await screen.findByRole('button', { name: 'Open menu' });
    expect(menu).toBeInTheDocument();
    expect(screen.getByText('Tasks', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).toBeNull();
    expect(screen.queryByRole('button', { name: /sidebar/i })).toBeNull();
  });

  it('opens the sidebar as a drawer and ignores the stored collapsed flag (MB-2)', async () => {
    phone();
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
    routes();
    renderApp({ route: '/chat' });
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('link', { name: 'New thread' })).toBeInTheDocument();
    expect(await within(drawer).findByText('First thread')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /sidebar/i })).toBeNull();
    expect(within(drawer).queryByRole('separator')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.querySelector('main')?.closest('[inert]')).not.toBeNull();
  });

  it('closes on the close button, the backdrop and Escape, and unlocks the page', async () => {
    phone();
    routes();
    renderApp({ route: '/chat' });
    const open = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
      return screen.findByRole('dialog', { name: 'Menu' });
    };

    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus();

    await open();
    await userEvent.click(screen.getByTestId('drawer-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();

    await open();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes after a navigation: a nav link and an opened thread', async () => {
    phone();
    routes();
    renderApp({ route: '/chat' });
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    let drawer = await screen.findByRole('dialog', { name: 'Menu' });
    await userEvent.click(within(drawer).getByRole('link', { name: 'Tasks' }));
    expect(await screen.findByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    // The drawer closes in an effect after the route changes, not in the same tick as the click.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    drawer = await screen.findByRole('dialog', { name: 'Menu' });
    await userEvent.click(await within(drawer).findByText('First thread'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('drops the drawer when the window grows past the phone breakpoint', async () => {
    const media = phone();
    routes();
    renderApp({ route: '/chat' });
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    await screen.findByRole('dialog', { name: 'Menu' });
    media.resize(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
  });
});

describe('Shell on a phone: the waiting badge (MB-3)', () => {
  beforeEach(() => window.localStorage.clear());

  it('counts the threads waiting for the owner and skips archived ones', async () => {
    phone();
    routes([
      thread({ id: 'a', waitingForOwner: true }),
      thread({ id: 'b', waitingForOwner: true }),
      thread({ id: 'c', waitingForOwner: true, archived: true }),
      thread({ id: 'd', waitingForOwner: false }),
    ]);
    renderApp({ route: '/tasks' });
    const menu = await screen.findByRole('button', { name: 'Open menu, 2 waiting for you' });
    expect(within(menu).getByTestId('waiting-badge')).toHaveTextContent('2');
  });

  it('has no badge when nothing waits', async () => {
    phone();
    routes([thread({ id: 'a', waitingForOwner: false })]);
    renderApp({ route: '/tasks' });
    const menu = await screen.findByRole('button', { name: 'Open menu' });
    expect(within(menu).queryByTestId('waiting-badge')).toBeNull();
  });
});
