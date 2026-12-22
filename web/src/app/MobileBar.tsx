import { forwardRef } from 'react';
import { useLocation } from 'react-router';
import { useThreads } from '../api/queries';
import { Icon } from '../components/Icon';
import { ConnectionIndicator } from './ConnectionIndicator';
import styles from './MobileBar.module.css';

const PAGE_NAMES: Record<string, string> = {
  chat: 'Jarvis',
  overview: 'Overview',
  tasks: 'Tasks',
  sessions: 'Session console',
  usage: 'Usage',
  connections: 'Connections',
  capabilities: 'Capabilities',
  config: 'Config',
};

/** MB-1: the page name; `Jarvis` in the chat, where the thread header already carries the thread title. */
function useScreenTitle(): string {
  const [section = '', id] = useLocation().pathname.split('/').filter(Boolean);
  if (section === 'tasks' && id) return 'Task';
  return PAGE_NAMES[section] ?? 'Jarvis';
}

/** MB-3: threads waiting for the owner, from the sidebar's own query; archived ones do not count. */
export function useWaitingCount(): number {
  const { data } = useThreads();
  return data?.filter((thread) => thread.waitingForOwner && !thread.archived).length ?? 0;
}

interface MobileBarProps {
  onMenu: () => void;
}

/** MB-1..MB-3: the phone's top bar, a menu button with the waiting badge, the title and the engine state. */
export const MobileBar = forwardRef<HTMLButtonElement, MobileBarProps>(function MobileBar(
  { onMenu },
  menuRef,
) {
  const title = useScreenTitle();
  const waiting = useWaitingCount();
  return (
    <header className={styles.bar}>
      <button
        ref={menuRef}
        type="button"
        className={styles.menu}
        aria-label={waiting > 0 ? `Open menu, ${waiting} waiting for you` : 'Open menu'}
        aria-haspopup="dialog"
        onClick={onMenu}
      >
        <Icon name="menu" size="lg" />
        {waiting > 0 ? (
          <span className={styles.badge} data-testid="waiting-badge" aria-hidden="true">
            {waiting > 9 ? '9+' : waiting}
          </span>
        ) : null}
      </button>
      <span className={styles.title} title={title}>
        {title}
      </span>
      <ConnectionIndicator compact />
    </header>
  );
});
