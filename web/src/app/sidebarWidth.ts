/** GR-20: the sidebar's width in px, user-resizable and kept in `localStorage`. */
export const SIDEBAR_WIDTH_KEY = 'jarvis.sidebar.width';
export const SIDEBAR_WIDTH_MIN = 220;
export const SIDEBAR_WIDTH_MAX = 420;
export const SIDEBAR_WIDTH_DEFAULT = 264;
/** One arrow key press moves the edge by this much. */
export const SIDEBAR_WIDTH_STEP = 16;

export function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_WIDTH_DEFAULT;
  return Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(value)));
}

/** The stored width, clamped; the default when nothing usable is stored. */
export function readSidebarWidth(): number {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_WIDTH_KEY);
    if (stored === null || !/^\d+$/.test(stored)) return SIDEBAR_WIDTH_DEFAULT;
    return clampSidebarWidth(Number(stored));
  } catch {
    return SIDEBAR_WIDTH_DEFAULT;
  }
}

export function writeSidebarWidth(width: number): void {
  try {
    if (width === SIDEBAR_WIDTH_DEFAULT) window.localStorage.removeItem(SIDEBAR_WIDTH_KEY);
    else window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
  } catch {
    // storage unavailable: the width still applies for this page view
  }
}
