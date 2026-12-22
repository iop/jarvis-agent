import { useCallback, useSyncExternalStore } from 'react';
import { isPhone } from '../../components/useIsPhone';

const KEY = 'jarvis.taskPanel';
/** Below this width the task panel is an overlay (GR-3), so it starts closed there. */
const OVERLAY_BELOW_PX = 1100;

const listeners = new Set<() => void>();
/** The choice made in this page view while `localStorage` is unavailable. */
let memory: boolean | null = null;

function read(): boolean {
  // MB-6: on a phone the panel covers the screen, so it starts closed and the desktop choice is not applied.
  if (isPhone()) return memory ?? false;
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    // storage unavailable: use this page view's choice, if any
  }
  if (memory !== null) return memory;
  return typeof window.matchMedia === 'function'
    ? window.matchMedia(`(min-width: ${OVERLAY_BELOW_PX}px)`).matches
    : true;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

/**
 * Whether the task panel is open (GR-2), shared by the thread header's toggle and the panel itself
 * (slice 5), and kept in `localStorage`. Every caller sees a change at once.
 */
export function useTaskPanel(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, read, () => true);
  const set = useCallback((next: boolean) => {
    if (isPhone()) {
      memory = next; // this page view only: the stored choice belongs to the desktop layout
      listeners.forEach((listener) => listener());
      return;
    }
    try {
      window.localStorage.setItem(KEY, next ? '1' : '0');
      memory = null;
    } catch {
      memory = next; // storage unavailable: the choice still applies for this page view
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [open, set];
}
