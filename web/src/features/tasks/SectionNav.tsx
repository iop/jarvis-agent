import { Link } from 'react-router';
import styles from './SectionNav.module.css';

export interface NavSection {
  id: string;
  label: string;
  /** A short figure beside the label, e.g. the token total. */
  hint?: string;
}

/** The task page's sections as tabs: real `#id` links, so a section can be linked to and reloaded. */
export function SectionNav({ sections, active }: { sections: NavSection[]; active: string }) {
  return (
    <nav aria-label="Task sections" className={styles.nav}>
      <ul className={styles.list}>
        {sections.map((section) => (
          <li key={section.id}>
            <Link
              to={{ hash: `#${section.id}` }}
              replace
              className={styles.link}
              aria-current={section.id === active ? 'page' : undefined}
            >
              {section.label}
              {section.hint ? <span className={styles.hint}>{section.hint}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
