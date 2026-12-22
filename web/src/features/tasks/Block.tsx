import { useId, type ReactNode } from 'react';
import styles from './Block.module.css';

interface BlockProps {
  title: string;
  /** Anchor id of the section, for the in-page nav. */
  id?: string;
  /** Extra content on the heading row (counters, links). */
  aside?: ReactNode;
  /** The content brings its own surface (a table), so the block adds no card. */
  bare?: boolean;
  children: ReactNode;
}

/** A titled section of the task page. Each block renders its own loading and error states inside. */
export function Block({ title, id, aside, bare = false, children }: BlockProps) {
  const headingId = useId();
  return (
    <section id={id} className={styles.block} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        {aside}
      </div>
      {bare ? children : <div className={styles.card}>{children}</div>}
    </section>
  );
}
