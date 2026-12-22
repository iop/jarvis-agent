import { Icon } from '../../components/Icon';
import type { AttachmentsApi } from './useAttachments';
import styles from './AttachmentTray.module.css';

const kb = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** ATT-01…ATT-03: what is attached to the message being written, with a remove control on each. */
export function AttachmentTray({ attachments }: { attachments: AttachmentsApi }) {
  const { items, notices } = attachments;
  if (items.length === 0 && notices.length === 0) return null;
  return (
    <div className={styles.tray}>
      {notices.length > 0 ? (
        <div role="alert" className={styles.notices}>
          {notices.map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
          <button type="button" className={styles.dismiss} onClick={attachments.dismissNotices}>
            Dismiss
          </button>
        </div>
      ) : null}
      {items.length > 0 ? (
        <ul className={styles.items} aria-label="Attachments">
          {items.map((item) => (
            <li key={item.key} className={styles.item} data-status={item.status}>
              {item.previewUrl !== null ? (
                <img className={styles.thumb} src={item.previewUrl} alt="" />
              ) : (
                <span className={styles.thumb} aria-hidden="true">
                  <Icon name="file" />
                </span>
              )}
              <span className={styles.meta}>
                <span className={styles.name}>{item.name}</span>
                <span className={styles.state} role={item.status === 'error' ? 'alert' : undefined}>
                  {item.status === 'uploading'
                    ? 'Uploading…'
                    : item.status === 'error'
                      ? (item.error ?? 'Upload failed')
                      : kb(item.sizeBytes)}
                </span>
              </span>
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove ${item.name}`}
                onClick={() => attachments.remove(item.key)}
              >
                <Icon name="close" size="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
