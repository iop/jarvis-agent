/** The task panel's width in px, user-resizable and kept in `localStorage` (like the sidebar, GR-20). */
export const PANEL_WIDTH_KEY = 'jarvis.taskPanel.width';
export const PANEL_WIDTH_MIN = 280;
export const PANEL_WIDTH_MAX = 720;
export const PANEL_WIDTH_DEFAULT = 300;
export const PANEL_WIDTH_STEP = 16;

export function clampPanelWidth(value: number): number {
  if (!Number.isFinite(value)) return PANEL_WIDTH_DEFAULT;
  return Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, Math.round(value)));
}

export function readPanelWidth(): number {
  try {
    const stored = window.localStorage.getItem(PANEL_WIDTH_KEY);
    if (stored === null || !/^\d+$/.test(stored)) return PANEL_WIDTH_DEFAULT;
    return clampPanelWidth(Number(stored));
  } catch {
    return PANEL_WIDTH_DEFAULT;
  }
}

export function writePanelWidth(width: number): void {
  try {
    if (width === PANEL_WIDTH_DEFAULT) window.localStorage.removeItem(PANEL_WIDTH_KEY);
    else window.localStorage.setItem(PANEL_WIDTH_KEY, String(width));
  } catch {
    // storage unavailable: the width still applies for this page view
  }
}
