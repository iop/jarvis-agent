import { useState } from 'react';
import { Link } from 'react-router';
import { useAnswerMessage, useCanMutate } from '../../../api/queries';
import { Markdown } from '../../../components/Markdown';
import { formatClock } from '../threadFilters';
import { ArtifactPreview } from './ArtifactPreview';
import styles from './Card.module.css';
import { ExplainFrame, explainPath } from './ExplainFrame';
import { WaitingLine } from './WaitingLine';
import type { CardProps } from './types';
import { useOnce } from './useOnce';

export function DecisionCard({ message, cancelled, stage }: CardProps<'decision'>) {
  const canMutate = useCanMutate();
  const once = useOnce(useAnswerMessage());
  const [changing, setChanging] = useState(false);
  const [comment, setComment] = useState('');
  const [pageOpen, setPageOpen] = useState(false);
  const { answer, answeredAt } = message;
  const answered = answer !== null && 'decision' in answer;
  const inactive = answered || once.sent || cancelled;
  const disabled = inactive || !canMutate;
  const taskPath = `/tasks/${encodeURIComponent(message.body.taskId)}`;
  // ADR-0033: spec.md and plan.md are for agents; the page replaces them on the card.
  const explain = message.body.explain === true;

  const send = (body: { decision: 'approve' } | { decision: 'request_changes'; comment: string }) =>
    once.submit({ messageId: message.id, body });

  let outcome: string | null = null;
  if (answered && answer) {
    const label = answer.decision === 'approve' ? 'Approved' : 'Changes requested';
    outcome = `${label}${answeredAt ? ` · ${formatClock(answeredAt)}` : ''}`;
  } else if (once.sent) {
    outcome = 'Answer sent…';
  } else if (cancelled) {
    outcome = 'Task cancelled';
  }

  return (
    <article
      className={`${styles.card} ${inactive ? styles.inactive : styles.waiting}`}
      data-action-card={inactive ? undefined : ''}
      aria-label={`Decision for ${message.body.taskId}`}
    >
      {inactive ? null : <WaitingLine kind="decision" stage={stage} at={message.createdAt} />}
      <h2 className={styles.heading}>Decision needed · {message.body.taskId}</h2>
      {explain ? (
        <>
          <p className={styles.lede}>
            The spec is ready. Look at the page before you answer: it draws what will change and
            asks only what is still open.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.button} ${styles.primary}`}
              data-variant="primary"
              aria-expanded={pageOpen}
              onClick={() => setPageOpen((open) => !open)}
            >
              {pageOpen ? 'Hide the spec page' : 'Open the spec page'}
            </button>
            <a
              className={styles.link}
              href={explainPath(message.body.taskId)}
              target="_blank"
              rel="noreferrer"
            >
              Open in a new tab ↗
            </a>
          </div>
          {pageOpen ? (
            <>
              <ExplainFrame taskId={message.body.taskId} />
              <p className={styles.hint}>
                Answers from the page go to the message box below. Sending them returns the spec to
                the worker; approve when nothing is left to change.
              </p>
            </>
          ) : null}
        </>
      ) : null}
      <Markdown>{message.body.summary}</Markdown>
      {!explain && message.body.artifacts.length > 0 ? (
        <ul className={styles.list} aria-label="Artifacts">
          {message.body.artifacts.map((name) => (
            <li key={name}>
              <ArtifactPreview taskId={message.body.taskId} name={name} />
            </li>
          ))}
        </ul>
      ) : null}
      {outcome ? <p className={styles.outcome}>{outcome}</p> : null}
      {answered && answer && 'comment' in answer && answer.comment ? (
        <p className={styles.text}>{answer.comment}</p>
      ) : null}
      {!inactive && changing ? (
        <div className={styles.actions}>
          <textarea
            className={styles.field}
            aria-label="What should change"
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            data-variant="primary"
            disabled={disabled || comment.trim() === ''}
            onClick={() => send({ decision: 'request_changes', comment: comment.trim() })}
          >
            Send changes
          </button>
        </div>
      ) : null}
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${changing ? '' : styles.primary}`}
          data-variant={changing ? 'outline' : 'primary'}
          disabled={disabled}
          onClick={() => send({ decision: 'approve' })}
        >
          Approve
        </button>
        <button
          type="button"
          className={styles.button}
          data-variant="outline"
          disabled={disabled}
          aria-expanded={changing}
          onClick={() => setChanging((open) => !open)}
        >
          Request changes
        </button>
        <Link className={styles.link} to={taskPath}>
          Open task →
        </Link>
      </div>
      {once.error ? <p className={styles.error}>Could not send: {once.error.message}</p> : null}
    </article>
  );
}
