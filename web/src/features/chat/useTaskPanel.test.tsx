import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTaskPanel } from './useTaskPanel';

const KEY = 'jarvis.taskPanel';

/** A viewport of `width` px: matchMedia answers `(min-width: N px)` queries for it. */
function viewport(width: number) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      const min = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
      const max = Number(/max-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity);
      return { matches: width >= min && width <= max, media: query } as MediaQueryList;
    }),
  );
}

describe('useTaskPanel', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('starts open on a wide viewport', () => {
    viewport(1100);
    const { result } = renderHook(() => useTaskPanel());
    expect(result.current[0]).toBe(true);
  });

  it('starts closed on a narrow viewport', () => {
    viewport(1099);
    const { result } = renderHook(() => useTaskPanel());
    expect(result.current[0]).toBe(false);
  });

  it('prefers the stored choice over the viewport default', () => {
    viewport(1400);
    window.localStorage.setItem(KEY, '0');
    expect(renderHook(() => useTaskPanel()).result.current[0]).toBe(false);
    viewport(800);
    window.localStorage.setItem(KEY, '1');
    expect(renderHook(() => useTaskPanel()).result.current[0]).toBe(true);
  });

  it('on a phone starts closed whatever the desktop choice, and does not store a change (MB-6)', () => {
    viewport(390);
    window.localStorage.setItem(KEY, '1');
    const { result } = renderHook(() => useTaskPanel());
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(KEY)).toBe('1');
    act(() => result.current[1](false));
    expect(window.localStorage.getItem(KEY)).toBe('1');
  });

  it('persists a change and tells every caller at once', () => {
    viewport(1400);
    const a = renderHook(() => useTaskPanel());
    const b = renderHook(() => useTaskPanel());
    act(() => a.result.current[1](false));
    expect(window.localStorage.getItem(KEY)).toBe('0');
    expect(a.result.current[0]).toBe(false);
    expect(b.result.current[0]).toBe(false);
    act(() => b.result.current[1](true));
    expect(window.localStorage.getItem(KEY)).toBe('1');
    expect(a.result.current[0]).toBe(true);
  });

  it('keeps the choice for the page view when localStorage is unavailable', () => {
    viewport(1400);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useTaskPanel());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    // a write that succeeds hands the choice back to storage and clears the in-memory one
    vi.restoreAllMocks();
    act(() => result.current[1](true));
  });

  it('falls back to the viewport default when localStorage is unavailable', () => {
    viewport(600);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(renderHook(() => useTaskPanel()).result.current[0]).toBe(false);
  });
});
