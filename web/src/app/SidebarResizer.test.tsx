import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { stubFetch } from '../test/fakeFetch';
import { overview } from '../test/fixtures';
import { renderApp } from '../test/renderWithProviders';
import { SIDEBAR_COLLAPSED_KEY } from './Sidebar';
import {
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_KEY,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
} from './sidebarWidth';

function open() {
  stubFetch({
    'GET /api/overview': overview(),
    'GET /api/threads': [],
    'GET /api/connections': {
      billingEnvDetected: false,
      claudeSubscription: true,
      connections: [],
    },
  });
  renderApp({ route: '/config' });
  return screen.findByRole('separator', { name: 'Resize sidebar' });
}

/** The shell grid that carries the width variable. */
const grid = (handle: HTMLElement) => handle.closest('aside')!.parentElement!;
const cssWidth = (handle: HTMLElement) => grid(handle).style.getPropertyValue('--sidebar-width');

describe('sidebar width (GR-20)', () => {
  beforeEach(() => window.localStorage.clear());

  it('is a vertical separator with value, minimum and maximum', async () => {
    const handle = await open();
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH_DEFAULT));
    expect(handle).toHaveAttribute('aria-valuemin', '220');
    expect(handle).toHaveAttribute('aria-valuemax', '420');
    expect(handle).toHaveAttribute('tabindex', '0');
    expect(cssWidth(handle)).toBe('264px');
  });

  it('moves by 16 px with the arrow keys and stores the width', async () => {
    const user = userEvent.setup();
    const handle = await open();
    handle.focus();
    await user.keyboard('{ArrowRight}');
    expect(handle).toHaveAttribute('aria-valuenow', '280');
    expect(cssWidth(handle)).toBe('280px');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('280');
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(handle).toHaveAttribute('aria-valuenow', '248');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('248');
  });

  it('jumps to the limits with Home and End and never passes them', async () => {
    const user = userEvent.setup();
    const handle = await open();
    handle.focus();
    await user.keyboard('{End}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH_MAX));
    await user.keyboard('{ArrowRight}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH_MAX));
    await user.keyboard('{Home}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH_MIN));
    await user.keyboard('{ArrowLeft}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH_MIN));
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('220');
  });

  it('resets to the default on a double click and forgets the stored width', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, '350');
    const handle = await open();
    expect(handle).toHaveAttribute('aria-valuenow', '350');
    await user.dblClick(handle);
    expect(handle).toHaveAttribute('aria-valuenow', '264');
    expect(cssWidth(handle)).toBe('264px');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
  });

  it('restores a stored width, clamps a stored value out of range and ignores junk', async () => {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, '9999');
    expect(await open()).toHaveAttribute('aria-valuenow', '420');
  });

  it('falls back to the default for an unusable stored value', async () => {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, 'wide');
    expect(await open()).toHaveAttribute('aria-valuenow', '264');
  });

  it('follows a pointer drag with capture, clamps it, and stores the width on release', async () => {
    const handle = await open();
    handle.setPointerCapture = () => {};
    fireEvent.pointerDown(handle, { button: 0, clientX: 264, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 304, pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '304');
    expect(cssWidth(handle)).toBe('304px');
    // Dragging far past the limit stops at the maximum.
    fireEvent.pointerMove(handle, { clientX: 2000, pointerId: 1 });
    expect(cssWidth(handle)).toBe('420px');
    // Nothing is stored until the pointer is released.
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
    fireEvent.pointerUp(handle, { clientX: 2000, pointerId: 1 });
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('420');
    expect(handle).toHaveAttribute('aria-valuenow', '420');
  });

  it('puts the width back when the drag is cancelled', async () => {
    const handle = await open();
    handle.setPointerCapture = () => {};
    fireEvent.pointerDown(handle, { button: 0, clientX: 264, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 200, pointerId: 1 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '264');
    expect(cssWidth(handle)).toBe('264px');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
  });

  it('is disabled while the sidebar is collapsed', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
    const handle = await open();
    expect(handle).toHaveAttribute('aria-disabled', 'true');
    expect(handle).toHaveAttribute('tabindex', '-1');
    handle.focus();
    await user.keyboard('{ArrowRight}');
    fireEvent.pointerDown(handle, { button: 0, clientX: 56, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 100, pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '264');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBeNull();
  });
});

describe('clampSidebarWidth', () => {
  it('rounds, clamps and falls back to the default', () => {
    expect(clampSidebarWidth(100)).toBe(220);
    expect(clampSidebarWidth(500)).toBe(420);
    expect(clampSidebarWidth(300.4)).toBe(300);
    expect(clampSidebarWidth(Number.NaN)).toBe(264);
  });
});
