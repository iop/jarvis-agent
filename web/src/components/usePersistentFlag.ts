import { useCallback, useState } from 'react';

/** A boolean kept in `localStorage` (`'1'` / `'0'`); falls back to `initial` when nothing usable is stored. */
export function usePersistentFlag(
  key: string,
  initial: boolean,
): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(key);
      return stored === '1' ? true : stored === '0' ? false : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: boolean) => {
      try {
        window.localStorage.setItem(key, next ? '1' : '0');
      } catch {
        // storage unavailable: the choice still applies for this page view
      }
      setValue(next);
    },
    [key],
  );
  return [value, set];
}
