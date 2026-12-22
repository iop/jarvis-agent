import { useState } from 'react';
import { useAnswerMessage, useCanMutate } from '../../../api/queries';
import { Icon } from '../../../components/Icon';
import { Markdown } from '../../../components/Markdown';
import { formatClock } from '../threadFilters';
import styles from './Card.module.css';
import { WaitingLine } from './WaitingLine';
import type { CardProps } from './types';
import { useOnce } from './useOnce';

export function QuestionCard({ message, cancelled, stage }: CardProps<'question'>) {
  const canMutate = useCanMutate();
  const once = useOnce(useAnswerMessage());
  const [text, setText] = useState('');
  const { answer, answeredAt } = message;
  const answeredText = answer !== null && 'text' in answer ? answer.text : null;
  const inactive = answeredText !== null || once.sent || cancelled;
  const disabled = inactive || !canMutate;

  const otherOptions = message.body.options.filter((option) => option !== answeredText);

  const send = (value: string) => once.submit({ messageId: message.id, body: { text: value } });

  let outcome: string | null = null;
  if (answeredText !== null) {
    outcome = `Answered${answeredAt ? ` · ${formatClock(answeredAt)}` : ''}`;
  } else if (once.sent) {
    outcome = 'Answer sent…';
  } else if (cancelled) {
    outcome = 'Task cancelled';
  }

  return (
    <article
      className={`${styles.card} ${inactive ? styles.inactive : styles.waiting}`}
      data-action-card={inactive ? undefined : ''}
      aria-label={`Question for ${message.body.taskId}`}
    >
      {inactive ? null : <WaitingLine kind="answer" stage={stage} at={message.createdAt} />}
      <h2 className={styles.heading}>Question · {message.body.taskId}</h2>
      <Markdown>{message.body.question}</Markdown>
      {outcome ? <p className={styles.outcome}>{outcome}</p> : null}
      {answeredText !== null ? (
        <div className={styles.answered}>
          <p className={styles.answer}>
            <Icon name="check" size="sm" />
            <span>{answeredText}</span>
          </p>
          {otherOptions.length > 0 ? (
            <details className={styles.otherOptions}>
              <summary>Other options ({otherOptions.length})</summary>
              <ul>
                {otherOptions.map((option) => (
                  <li key={option}>{option}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}
      {!inactive && message.body.options.length > 0 ? (
        <div className={styles.options} role="group" aria-label="Options">
          {message.body.options.map((option) => (
            <button
              key={option}
              type="button"
              className={`${styles.button} ${styles.option}`}
              data-variant="outline"
              disabled={disabled}
              onClick={() => send(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      {!inactive ? (
        <div className={styles.answerRow}>
          <input
            className={styles.field}
            aria-label="Your answer"
            value={text}
            disabled={disabled}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && text.trim() !== '') send(text.trim());
            }}
          />
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            data-variant="primary"
            disabled={disabled || text.trim() === ''}
            onClick={() => send(text.trim())}
          >
            Answer
          </button>
        </div>
      ) : null}
      {once.error ? <p className={styles.error}>Could not send: {once.error.message}</p> : null}
    </article>
  );
}
