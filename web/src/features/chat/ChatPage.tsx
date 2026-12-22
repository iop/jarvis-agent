import { useParams } from 'react-router';
import styles from './ChatPage.module.css';
import { NewThread } from './NewThread';
import { ThreadView } from './ThreadView';

/** `/chat` and `/chat/:threadId`: the open thread, or the new-thread prompt. The thread list lives in the shell's sidebar. */
export function ChatPage() {
  const { threadId } = useParams();
  return (
    <div className={styles.page}>
      {threadId ? <ThreadView threadId={threadId} /> : <NewThread />}
    </div>
  );
}
