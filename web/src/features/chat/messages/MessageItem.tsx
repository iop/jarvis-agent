import type { ActiveRunDto, MessageDto, TaskStage } from '@jarvis/shared';
import { useCanMutate, useSendNow } from '../../../api/queries';
import { Icon } from '../../../components/Icon';
import { Markdown } from '../../../components/Markdown';
import styles from './Card.module.css';
import { DeleteMessageButton } from './DeleteMessageButton';
import { DecisionCard } from './DecisionCard';
import { PermissionCard } from './PermissionCard';
import { QuestionCard } from './QuestionCard';
import { ResultCard } from './ResultCard';
import { MessageAttachments } from './MessageAttachments';
import { StatusCard } from './StatusCard';
import type { MessageOf } from './types';
import { formatMessageTime } from './messageTime';
import { isSystemLine } from './groupSystem';
import { SystemLine } from './SystemLines';

interface MessageItemProps {
  message: MessageDto;
  cancelled: boolean;
  onRetry: (text: string, attachmentIds?: string[]) => void;
  /** The thread task's stage, for the line above a card that waits for the owner. */
  stage?: TaskStage | null;
  /** The run working in the thread, for the status block's running command and Stop. */
  activeRun?: ActiveRunDto | null;
}

/**
 * The worker got the message but is waiting on a subagent that started before it arrived: the CLI
 * reads it only when that subagent returns. Returns the subagent's name, or null.
 */
export function unreadBehind(
  message: MessageOf<'owner'>,
  activeRun: ActiveRunDto | null | undefined,
): string | null {
  const subagent = activeRun?.subagent;
  if (message.body.delivery !== 'delivered' || subagent == null) return null;
  if (activeRun?.role !== 'worker' || message.taskId === null || message.taskId !== activeRun.taskId) {
    return null;
  }
  return message.createdAt >= subagent.startedAt ? subagent.name : null;
}

export function OwnerBubble({
  message,
  onRetry,
  activeRun,
}: {
  message: MessageOf<'owner'>;
  onRetry: (text: string, attachmentIds?: string[]) => void;
  activeRun?: ActiveRunDto | null;
}) {
  const { text, delivery, attachments } = message.body;
  const behind = unreadBehind(message, activeRun);
  return (
    <div className={styles.bubbleRow}>
      <div className={`${styles.bubble} ${delivery === 'failed' ? styles.failed : ''}`}>
        {text === '' ? null : <p className={styles.text}>{text}</p>}
        <MessageAttachments
          threadId={message.threadId}
          attachments={attachments}
          sent={delivery !== 'failed'}
        />
        {delivery === 'failed' ? (
          <div className={styles.footer}>
            <span className={styles.markDanger}>
              <Icon name="error" size="sm" />
              failed to send
            </span>
            <button
              type="button"
              className={styles.footerAction}
              onClick={() =>
                onRetry(
                  text,
                  attachments.map((file) => file.id),
                )
              }
            >
              Retry
            </button>
          </div>
        ) : null}
        {behind !== null ? (
          <div className={styles.footer}>
            <span className={styles.mark} title="The worker reads it when its current subagent returns">
              <Icon name="clock" size="sm" />
              Delivered, not yet read: the worker reads it after {behind} finishes
            </span>
          </div>
        ) : null}
        {delivery === 'queued' ? (
          <div className={styles.footer}>
            <span className={styles.mark}>
              <Icon name="clock" size="sm" />
              Queued
            </span>
            {message.taskId !== null ? <SendNowButton messageId={message.id} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The message waits for its task's worker, which is not running: hand it to the dispatcher now,
 * the way Claude Code lets a queued message through.
 */
function SendNowButton({ messageId }: { messageId: string }) {
  const canMutate = useCanMutate();
  const sendNow = useSendNow();
  return (
    <button
      type="button"
      className={styles.footerAction}
      title="The task's worker is not running. Hand this message to the dispatcher, which answers now."
      disabled={!canMutate || sendNow.isPending}
      onClick={() => sendNow.mutate(messageId)}
    >
      Send now
    </button>
  );
}

/**
 * Every message carries the time it was posted (GR-22): quiet, shown on hover and focus, always in
 * the accessible tree and in a tooltip.
 */
export function MessageItem(props: MessageItemProps) {
  const { message } = props;
  if (isSystemLine(message)) return <SystemLine message={message} />;
  const own = message.kind === 'owner' && message.body.source === 'owner';
  const time = formatMessageTime(message.createdAt);
  return (
    <div className={own ? styles.entryOwn : styles.entry}>
      <MessageBody {...props} />
      <time className={styles.time} dateTime={message.createdAt} title={time.full}>
        {time.short}
      </time>
      <DeleteMessageButton
        message={message}
        className={own ? styles.deleteOwn : styles.deleteOther}
      />
    </div>
  );
}

function MessageBody({ message, cancelled, onRetry, stage, activeRun }: MessageItemProps) {
  switch (message.kind) {
    case 'owner':
      return <OwnerBubble message={message} onRetry={onRetry} activeRun={activeRun} />;
    case 'jarvis':
      return (
        <div className={styles.jarvis} role="group" aria-label="Jarvis">
          <Markdown>{message.body.text}</Markdown>
        </div>
      );
    case 'status':
      return <StatusCard message={message} activeRun={activeRun} />;
    case 'decision':
      return <DecisionCard message={message} cancelled={cancelled} stage={stage} />;
    case 'question':
      return <QuestionCard message={message} cancelled={cancelled} stage={stage} />;
    case 'permission':
      return <PermissionCard message={message} cancelled={cancelled} stage={stage} />;
    case 'result':
      return <ResultCard message={message} />;
    case 'system':
      return null;
  }
}
