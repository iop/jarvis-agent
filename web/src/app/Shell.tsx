import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Banners } from './Banners';
import { MobileBar } from './MobileBar';
import { MobileDrawer } from './MobileDrawer';
import { Sidebar } from './Sidebar';
import { readSidebarWidth, writeSidebarWidth } from './sidebarWidth';
import { useIsPhone } from '../components/useIsPhone';
import styles from './Shell.module.css';

/**
 * The app, edge to edge (GR-24): sidebar, main column and a slot for the task panel. The chat route's
 * column carries the soft chat background (GR-26, `data-chat`); other routes are plain. The sidebar width is a CSS
 * variable on the window grid (GR-20): a drag updates it directly, and React state only follows when
 * the drag ends, so the feed does not re-render on every pointer move. Below 720 px (MB-1, MB-2) the
 * sidebar is a drawer opened from a top bar instead of a column.
 */
export function Shell() {
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth);
  const location = useLocation();
  const inChat = /^\/chat(\/|$)/.test(location.pathname);
  const phone = useIsPhone();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawerOpen = phone && menuOpen;

  // Any navigation closes the drawer; growing past the phone breakpoint drops it (MB-2).
  useEffect(() => setMenuOpen(false), [location.key]);
  useEffect(() => {
    if (!phone) setMenuOpen(false);
  }, [phone]);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButton.current?.focus();
  }, []);
  const windowRef = useRef<HTMLDivElement>(null);

  const preview = useCallback((width: number) => {
    windowRef.current?.style.setProperty('--sidebar-width', `${width}px`);
  }, []);
  const commit = useCallback(
    (width: number) => {
      preview(width);
      setSidebarWidth(width);
      writeSidebarWidth(width);
    },
    [preview],
  );

  return (
    <div
      ref={windowRef}
      className={styles.window}
      style={{ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties}
    >
      {phone ? (
        <>
          <div className={styles.barSlot} inert={drawerOpen}>
            <MobileBar ref={menuButton} onMenu={() => setMenuOpen(true)} />
          </div>
          {drawerOpen ? (
            <MobileDrawer onClose={closeMenu}>
              <Sidebar
                phone
                onClose={closeMenu}
                width={sidebarWidth}
                onWidthPreview={preview}
                onWidthCommit={commit}
              />
            </MobileDrawer>
          ) : null}
        </>
      ) : (
        <Sidebar width={sidebarWidth} onWidthPreview={preview} onWidthCommit={commit} />
      )}
      <div className={styles.column} data-chat={inChat || undefined} inert={drawerOpen}>
        <Banners />
        <main className={styles.main} tabIndex={0}>
          <Outlet />
        </main>
      </div>
      {/* The task panel renders into this slot; empty it takes no space, below 1100 px it is an overlay. */}
      <aside
        id="task-panel-slot"
        className={styles.panelSlot}
        aria-label="Task panel"
        inert={drawerOpen}
      />
    </div>
  );
}
