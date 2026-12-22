import { createContext, useContext } from 'react';
import ReactMarkdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Markdown.module.css';

/**
 * Renders agent, Notion and PR text as React elements. Raw HTML is never interpreted (SEC-03): react-markdown
 * shows it as text, and no raw-HTML plugin is installed. `remark-gfm` adds tables, strikethrough and
 * task lists; task-list checkboxes come out disabled.
 */

type HastNode = NonNullable<ExtraProps['node']>['children'][number];

/** The words of one list item, without the items of lists nested in it. */
function itemText(node: HastNode): string {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element' || node.tagName === 'ul' || node.tagName === 'ol') return '';
  return node.children.map(itemText).join('');
}

const TaskName = createContext('');

/** A task-list checkbox (the only input markdown yields) is named by its item's text. */
function TaskCheckbox({ checked, disabled }: { checked: boolean; disabled: boolean }) {
  const name = useContext(TaskName);
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      readOnly
      aria-label={name || 'Task'}
    />
  );
}

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  input: ({ checked, disabled }) => (
    <TaskCheckbox checked={checked === true} disabled={disabled === true} />
  ),
  li: ({ node, className, children }) =>
    className?.includes('task-list-item') ? (
      <li className={styles.task}>
        <TaskName value={node ? itemText(node).trim() : ''}>{children}</TaskName>
      </li>
    ) : (
      <li className={className}>{children}</li>
    ),
};

export function Markdown({ children }: { children: string }) {
  return (
    <div className={styles.markdown}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
