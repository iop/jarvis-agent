import { useState } from 'react';
import type { AttachmentDto } from '@jarvis/shared';
import { attachmentUrl } from '../../../api/client';
import { useAttachmentAvailable } from '../../../api/queries';
import { Icon } from '../../../components/Icon';
import styles from './MessageAttachments.module.css';

const kb = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** ATT-07: the file is gone (it is deleted when its task ends), so the name stays and the picture does not. */
function Gone({ attachment }: { attachment: AttachmentDto }) {
  return (
    <span className={styles.gone}>
      <Icon name="file" size="sm" />
      <span className={styles.goneName}>{attachment.name}</span>
      <span className={styles.goneNote}>removed after the task ended</span>
    </span>
  );
}

function Image({ threadId, attachment }: { threadId: string; attachment: AttachmentDto }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <Gone attachment={attachment} />;
  const url = attachmentUrl(threadId, attachment.id);
  return (
    <a className={styles.imageLink} href={url} target="_blank" rel="noreferrer">
      <img
        className={styles.image}
        src={url}
        alt={attachment.name}
        loading="lazy"
        onError={() => setBroken(true)}
      />
    </a>
  );
}

function Pdf({ threadId, attachment }: { threadId: string; attachment: AttachmentDto }) {
  const url = attachmentUrl(threadId, attachment.id);
  const available = useAttachmentAvailable(url);
  if (available.data === false) return <Gone attachment={attachment} />;
  return (
    <a className={styles.pdf} href={url} download={attachment.name}>
      <Icon name="file" size="sm" />
      <span className={styles.pdfName}>{attachment.name}</span>
      <span className={styles.pdfSize}>PDF · {kb(attachment.sizeBytes)}</span>
    </a>
  );
}

/** ATT-06: a sent message shows its images as thumbnails and each PDF as a card. */
export function MessageAttachments({
  threadId,
  attachments,
  sent,
}: {
  threadId: string;
  attachments: readonly AttachmentDto[];
  /** False for a message that never reached the engine: its files cannot be fetched, so only names show. */
  sent: boolean;
}) {
  if (attachments.length === 0) return null;
  return (
    <ul className={styles.list} aria-label="Attached files">
      {attachments.map((attachment) => (
        <li key={attachment.id} className={styles.item}>
          {!sent ? (
            <span className={styles.gone}>
              <Icon name="file" size="sm" />
              <span className={styles.goneName}>{attachment.name}</span>
            </span>
          ) : attachment.contentType === 'application/pdf' ? (
            <Pdf threadId={threadId} attachment={attachment} />
          ) : (
            <Image threadId={threadId} attachment={attachment} />
          )}
        </li>
      ))}
    </ul>
  );
}
