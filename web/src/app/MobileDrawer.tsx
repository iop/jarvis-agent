import { useEffect, useRef, type ReactNode } from 'react';
import styles from './MobileDrawer.module.css';

interface MobileDrawerProps {
  onClose: () => void;
  children: ReactNode;
}

/**
 * MB-2: the sidebar as a modal drawer over a dimmed backdrop. Mounted only while open. Focus moves
 * into it (the rest of the shell is `inert`), the page behind does not scroll, and `Escape` or a tap
 * on the backdrop closes it.
 */
export function MobileDrawer({ onClose, children }: MobileDrawerProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('button[aria-label="Close menu"]')?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={styles.root}>
      <div className={styles.backdrop} data-testid="drawer-backdrop" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Menu" className={styles.panel}>
        {children}
      </div>
    </div>
  );
}
