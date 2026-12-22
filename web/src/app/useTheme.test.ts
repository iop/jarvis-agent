import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY, useTheme } from './useTheme';

type Listener = () => void;

function stubSystem(light: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches: light,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    set(next: boolean) {
      query.matches = next;
      listeners.forEach((l) => l());
    },
  };
}

describe('useTheme', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
  });
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('follows prefers-color-scheme until the owner chooses', () => {
    const system = stubSystem(false);
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    act(() => system.set(true));
    expect(result.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('reads the stored choice over the system preference', () => {
    stubSystem(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('switches without a reload, persists, and stops following the system', () => {
    const system = stubSystem(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.toggleTheme());
    expect(result.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    act(() => system.set(false));
    expect(result.current.theme).toBe('light');
  });

  it('ignores an invalid stored value', () => {
    stubSystem(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
  });
  it('ignores later OS changes once the owner has chosen, even the same value', () => {
    const system = stubSystem(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setTheme('dark'));
    act(() => system.set(true));

    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('keeps following the OS across several changes before any choice', () => {
    const system = stubSystem(false);
    const { result } = renderHook(() => useTheme());

    act(() => system.set(true));
    act(() => system.set(false));

    expect(result.current.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('does not write storage just by following the OS', () => {
    stubSystem(true);
    renderHook(() => useTheme());
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('toggles back and forth, persisting each step', () => {
    stubSystem(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.toggleTheme());
    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('toggles away from a stored choice, not from the OS preference', () => {
    stubSystem(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    const { result } = renderHook(() => useTheme());

    act(() => result.current.toggleTheme());

    expect(result.current.theme).toBe('dark');
  });

  it('setTheme applies an explicit theme and persists it', () => {
    stubSystem(false);
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setTheme('light'));

    expect(result.current.theme).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('a persisted choice survives a remount (reload)', () => {
    stubSystem(false);
    const first = renderHook(() => useTheme());
    act(() => first.result.current.setTheme('light'));
    first.unmount();
    delete document.documentElement.dataset.theme;

    const second = renderHook(() => useTheme());

    expect(second.result.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('uses dark when the browser has no matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
  });

  it('still applies the choice for this page view when storage throws', () => {
    stubSystem(false);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const { result } = renderHook(() => useTheme());

    act(() => result.current.setTheme('light'));

    expect(result.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    setItem.mockRestore();
  });

  it('falls back to the OS preference when reading storage throws', () => {
    stubSystem(true);
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('light');
    getItem.mockRestore();
  });

  it('stops listening to the OS on unmount', () => {
    const system = stubSystem(false);
    const { result, unmount } = renderHook(() => useTheme());
    unmount();
    expect(() => act(() => system.set(true))).not.toThrow();
    expect(result.current.theme).toBe('dark');
  });
});
