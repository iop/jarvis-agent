import { useState } from 'react';
import { Link } from 'react-router';
import type { ThreadDto } from '@jarvis/shared';
import { useArchiveThread, useCanMutate } from '../../api/queries';
import { ErrorBlock } from '../../components/ErrorBlock';
import { Icon } from '../../components/Icon';
import { Loading } from '../../components/Loading';
import { RelativeTime } from '../../components/RelativeTime';
import { repoBadgeStyle } from '../../components/repoBadge';
import { usePersistentFlag } from '../../components/usePersistentFlag';
import {
  FILTERS,
  filterThreads,
  groupThreads,
  matchesSearch,
  sortNewestFirst,
  threadGroup,
  threadStateLabel,
  type ThreadFilter,
} from './threadFilters';
import styles from './ThreadList.module.css';

/** localStorage key for the collapsed state of the `Settled` group (GR-5). */
export const SETTLED_COLLAPSED_KEY = 'jarvis.sidebar.settledCollapsed';

/** `Settled` can hold hundreds of threads: show a page at a time. */
const SETTLED_PAGE = 30;

interface ThreadListProps {
  threads: ThreadDto[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  selectedId: string | undefined;
  /** Lets the column's resize handle point at the list (`aria-controls`). */
  id?: string;
}

export function ThreadList({ threads, loading, error, onRetry, selectedId, id }: ThreadListProps) {
  const [filter, setFilter] = useState<ThreadFilter>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [settledCollapsed, setSettledCollapsed] = usePersistentFlag(SETTLED_COLLAPSED_KEY, true);
  const [settledShown, setSettledShown] = useState(SETTLED_PAGE);

  const matching = (threads ? filterThreads(threads, filter) : []).filter((thread) =>
    matchesSearch(thread, query),
  );
  // A search or a filter is looking for something: show Settled matches even while it is collapsed.
  const looking = query.trim() !== '' || filter !== 'all';
  const activeFilter = FILTERS.find(({ id }) => id === filter);

  return (
    <section id={id} className={styles.list} aria-label="Threads">
      <div className={styles.top}>
        <div className={styles.toolbar}>
          <div className={styles.search}>
            <Icon name="search" size="sm" className={styles.searchIcon} />
            <input
              type="search"
              name="thread-search"
              className={styles.searchInput}
              aria-label="Search threads"
              placeholder="Search threads…"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <button
            type="button"
            className={styles.filterButton}
            aria-label="Filter threads"
            title="Filter threads"
            aria-expanded={filtersOpen}
            aria-controls="thread-filters"
            data-active={filter !== 'all' || undefined}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <Icon name="filter" size="sm" />
          </button>
          <Link to="/chat" className={styles.newThread} aria-label="New thread" title="New thread">
            <Icon name="newThread" size="sm" />
          </Link>
        </div>
        {filtersOpen ? (
          <div id="thread-filters" role="group" aria-label="Filter" className={styles.filters}>
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={styles.filter}
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {filter !== 'all' && activeFilter ? (
          <p className={styles.activeFilter}>
            Filter: {activeFilter.label}
            <button type="button" className={styles.clear} onClick={() => setFilter('all')}>
              Clear
            </button>
          </p>
        ) : null}
      </div>
      <div className={styles.scroll}>
        {loading ? <Loading label="Loading threads…" /> : null}
        {error ? (
          <ErrorBlock error={error} title="Could not load threads" onRetry={onRetry} />
        ) : null}
        {threads && matching.length === 0 ? (
          <p className={styles.empty}>
            {threads.length === 0
              ? 'No threads yet. Describe a task to start one.'
              : 'No threads match. Change the search or the filter.'}
          </p>
        ) : null}
        {filter === 'archived' ? (
          matching.length > 0 ? (
            <ThreadRows
              threads={sortNewestFirst(matching)}
              selectedId={selectedId}
              label="Archived"
            />
          ) : null
        ) : (
          groupThreads(matching)
            .filter((group) => group.threads.length > 0)
            .map((group) => {
              const collapsible = group.id === 'settled';
              const collapsed = collapsible && settledCollapsed && !looking;
              const shown = collapsible ? group.threads.slice(0, settledShown) : group.threads;
              return (
                <section
                  key={group.id}
                  className={styles.group}
                  aria-label={group.label}
                  data-group={group.id}
                >
                  <h2 className={styles.groupHead}>
                    {collapsible ? (
                      <button
                        type="button"
                        className={styles.groupToggle}
                        aria-expanded={!collapsed}
                        aria-controls={`group-${group.id}`}
                        onClick={() => setSettledCollapsed(!settledCollapsed)}
                      >
                        <Icon name={collapsed ? 'chevronRight' : 'chevronDown'} size="sm" />
                        {group.label}
                        <span className={styles.count}>{group.threads.length}</span>
                      </button>
                    ) : (
                      <span className={styles.groupLabel}>
                        {group.label}
                        <span className={styles.count}>{group.threads.length}</span>
                      </span>
                    )}
                  </h2>
                  {collapsed ? null : (
                    <div id={`group-${group.id}`}>
                      <ThreadRows threads={shown} selectedId={selectedId} label={group.label} />
                      {shown.length < group.threads.length ? (
                        <button
                          type="button"
                          className={styles.more}
                          onClick={() => setSettledShown((n) => n + SETTLED_PAGE)}
                        >
                          Show {Math.min(SETTLED_PAGE, group.threads.length - shown.length)} more
                        </button>
                      ) : null}
                    </div>
                  )}
                </section>
              );
            })
        )}
      </div>
    </section>
  );
}

function ThreadRows({
  threads,
  selectedId,
  label,
}: {
  threads: ThreadDto[];
  selectedId: string | undefined;
  label: string;
}) {
  return (
    <ul className={styles.rows} aria-label={`${label} threads`}>
      {threads.map((thread) => (
        <ThreadRow key={thread.id} thread={thread} open={thread.id === selectedId} />
      ))}
    </ul>
  );
}

function ThreadRow({ thread, open }: { thread: ThreadDto; open: boolean }) {
  const canMutate = useCanMutate();
  const archive = useArchiveThread();
  const state = threadStateLabel(thread);
  const group = threadGroup(thread);
  return (
    <li className={styles.item}>
      <Link
        to={`/chat/${encodeURIComponent(thread.id)}`}
        className={styles.row}
        aria-current={open ? 'page' : undefined}
      >
        <span className={styles.line1}>
          {thread.repo ? (
            <>
              <span className={styles.badge} style={repoBadgeStyle(thread.repo)} aria-hidden="true">
                {thread.repo.split('/').pop()?.charAt(0).toUpperCase()}
              </span>
              <span className={styles.repo}>{thread.repo}</span>
            </>
          ) : (
            <span className={styles.title} title={thread.title}>
              {thread.title}
            </span>
          )}
          <span className={styles.time}>
            <RelativeTime at={thread.lastActivityAt} />
          </span>
        </span>
        {thread.repo ? (
          <span className={styles.title} title={thread.title}>
            {thread.title}
          </span>
        ) : (
          <span className="visually-hidden">No repo</span>
        )}
        {thread.branch || state ? (
          <span className={styles.line3}>
            {thread.branch ? <span className={styles.branch}>{thread.branch}</span> : null}
            {state ? (
              <span className={`${styles.state} ${styles[group]}`}>
                <span aria-hidden="true" className={styles.dot} />
                {state}
              </span>
            ) : null}
          </span>
        ) : null}
      </Link>
      <button
        type="button"
        className={styles.archive}
        aria-label={`${thread.archived ? 'Unarchive' : 'Archive'} ${thread.title}`}
        title={thread.archived ? 'Unarchive' : 'Archive'}
        disabled={!canMutate}
        onClick={() => archive.mutate({ threadId: thread.id, archived: !thread.archived })}
      >
        <Icon name={thread.archived ? 'unarchive' : 'archive'} size="sm" />
      </button>
    </li>
  );
}
