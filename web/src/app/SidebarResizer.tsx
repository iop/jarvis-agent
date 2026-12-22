import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  SIDEBAR_WIDTH_STEP,
  clampSidebarWidth,
} from './sidebarWidth';
import styles from './SidebarResizer.module.css';

interface SidebarResizerProps {
  /** The committed width. */
  width: number;
  /** A collapsed sidebar has a fixed rail width. */
  disabled: boolean;
  /** Called while dragging: apply the width without re-rendering the app. */
  onPreview: (width: number) => void;
  /** Called when the owner is done: keep and store the width. */
  onCommit: (width: number) => void;
  /**
   * Another pane's limits (the task panel). `side: 'start'` puts the handle on the pane's left edge,
   * where dragging left widens it. Defaults: the sidebar's.
   */
  pane?: {
    readonly label: string;
    readonly side: 'start' | 'end';
    readonly min: number;
    readonly max: number;
    readonly initial: number;
    readonly step: number;
    readonly clamp: (value: number) => number;
  };
}

const SIDEBAR_PANE = {
  label: 'Resize sidebar',
  side: 'end',
  min: SIDEBAR_WIDTH_MIN,
  max: SIDEBAR_WIDTH_MAX,
  initial: SIDEBAR_WIDTH_DEFAULT,
  step: SIDEBAR_WIDTH_STEP,
  clamp: clampSidebarWidth,
} as const;

/**
 * GR-20: a vertical splitter on the sidebar's right edge. Drag with the pointer (captured, so the drag
 * survives leaving the handle), arrow keys move by 16 px, Home and End jump to the limits, a double
 * click restores the default. Below 720 px the sidebar is stacked and the handle is hidden by CSS.
 */
export function SidebarResizer({
  width,
  disabled,
  onPreview,
  onCommit,
  pane = SIDEBAR_PANE,
}: SidebarResizerProps) {
  const grow = pane.side === 'end' ? 1 : -1;
  const [drag, setDrag] = useState<{ startX: number; startWidth: number; live: number } | null>(
    null,
  );
  const now = drag?.live ?? width;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({ startX: event.clientX, startWidth: width, live: width });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const next = pane.clamp(drag.startWidth + grow * (event.clientX - drag.startX));
    if (next === drag.live) return;
    setDrag({ ...drag, live: next });
    onPreview(next);
  };

  const finish = (commit: boolean) => {
    if (!drag) return;
    const final = commit ? drag.live : drag.startWidth;
    setDrag(null);
    onPreview(final);
    if (commit) onCommit(final);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
        next = width + grow * pane.step;
        break;
      case 'ArrowLeft':
        next = width - grow * pane.step;
        break;
      case 'ArrowUp':
        next = width + pane.step;
        break;
      case 'ArrowDown':
        next = width - pane.step;
        break;
      case 'Home':
        next = pane.min;
        break;
      case 'End':
        next = pane.max;
        break;
    }
    if (next === null) return;
    event.preventDefault();
    onCommit(pane.clamp(next));
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={pane.label}
      aria-valuenow={now}
      aria-valuemin={pane.min}
      aria-valuemax={pane.max}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      title={disabled ? undefined : 'Drag to resize, double-click to reset'}
      className={styles.handle}
      data-side={pane.side}
      data-dragging={drag ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => finish(true)}
      onPointerCancel={() => finish(false)}
      onKeyDown={onKeyDown}
      onDoubleClick={() => {
        if (!disabled) onCommit(pane.initial);
      }}
    />
  );
}
