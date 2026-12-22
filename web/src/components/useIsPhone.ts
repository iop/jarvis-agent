import { useSyncExternalStore } from 'react';

/** The phone layout (MB-*): below 720 px. The same breakpoint the CSS uses. */
export const PHONE_QUERY = '(max-width: 719px)';

const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/** Whether the phone layout applies right now; false where `matchMedia` is missing. */
export const isPhone = () => supported() && window.matchMedia(PHONE_QUERY).matches;

function subscribe(listener: () => void) {
  if (!supported()) return () => undefined;
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener?.('change', listener);
  return () => query.removeEventListener?.('change', listener);
}

/** Tracks the phone breakpoint, re-rendering when the window crosses it. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
