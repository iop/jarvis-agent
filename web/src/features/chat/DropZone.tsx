import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import styles from './DropZone.module.css';

const hasFiles = (event: DragEvent): boolean =>
  event.dataTransfer?.types.includes('Files') ?? false;

/** ATT-20: dragging files over the chat area shows a drop target over all of it; dropping attaches them. */
export function DropZone({
  onFiles,
  disabled = false,
  children,
  className,
  region,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  /** Makes the zone a named landmark (the thread view uses its title). */
  region?: string;
}) {
  const [active, setActive] = useState(false);
  // dragenter and dragleave fire for every child; the depth tells when the pointer really left.
  const depth = useRef(0);

  const enter = (event: DragEvent) => {
    if (disabled || !hasFiles(event)) return;
    event.preventDefault();
    depth.current += 1;
    setActive(true);
  };
  const over = (event: DragEvent) => {
    if (disabled || !hasFiles(event)) return;
    event.preventDefault();
  };
  const leave = (event: DragEvent) => {
    if (disabled || !hasFiles(event)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setActive(false);
  };
  const drop = (event: DragEvent) => {
    if (disabled || !hasFiles(event)) return;
    event.preventDefault();
    depth.current = 0;
    setActive(false);
    onFiles([...event.dataTransfer.files]);
  };

  return (
    <div
      className={`${styles.zone} ${className ?? ''}`}
      {...(region === undefined ? {} : { role: 'region', 'aria-label': region })}
      onDragEnter={enter}
      onDragOver={over}
      onDragLeave={leave}
      onDrop={drop}
    >
      {children}
      {active ? (
        <div className={styles.overlay} data-testid="drop-target">
          Drop files to attach them
        </div>
      ) : null}
    </div>
  );
}
