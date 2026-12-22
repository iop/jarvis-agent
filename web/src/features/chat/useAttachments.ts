import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ATTACHMENT_CONTENT_TYPES,
  AttachmentDtoSchema,
  type AttachmentContentType,
  type AttachmentDto,
} from '@jarvis/shared';
import { upload } from '../../api/client';
import { useConfig } from '../../api/queries';

/** Used until `/api/config` answers; the same as the engine's defaults. */
const DEFAULT_LIMITS = { maxFileMb: 10, maxPerMessage: 5 } as const;

export interface AttachmentItem {
  readonly key: number;
  readonly name: string;
  readonly sizeBytes: number;
  readonly contentType: string;
  /** A local object URL of an image, for the thumbnail; null for a PDF or where the browser has none. */
  readonly previewUrl: string | null;
  readonly status: 'uploading' | 'ready' | 'error';
  readonly attachment: AttachmentDto | null;
  readonly error: string | null;
}

export interface AttachmentsApi {
  readonly items: readonly AttachmentItem[];
  /** Why a file was refused (ATT-03); the other files and the text stay. */
  readonly notices: readonly string[];
  readonly busy: boolean;
  readonly readyIds: readonly string[];
  readonly maxFileMb: number;
  addFiles(files: Iterable<File>): void;
  remove(key: number): void;
  dismissNotices(): void;
  /** Take the ready items for a send and empty the tray; `restore` puts them back if the send fails. */
  take(): readonly AttachmentItem[];
  restore(items: readonly AttachmentItem[]): void;
}

const isSupported = (type: string): type is AttachmentContentType =>
  (ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(type);

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : 'The upload failed.';
}

/** ATT-01…ATT-03: paste, drop or pick files; each is uploaded at once and can be removed before sending. */
export function useAttachments(): AttachmentsApi {
  const config = useConfig();
  const limits = config.data?.valid === true ? config.data.config.attachments : DEFAULT_LIMITS;
  const [items, setItems] = useState<readonly AttachmentItem[]>([]);
  const [notices, setNotices] = useState<readonly string[]>([]);
  const nextKey = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  const forget = (item: AttachmentItem) => {
    if (item.previewUrl !== null) {
      URL.revokeObjectURL(item.previewUrl);
      previews.current.delete(item.previewUrl);
    }
  };

  const patch = (key: number, change: Partial<AttachmentItem>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const addFiles = useCallback(
    (files: Iterable<File>) => {
      const refused: string[] = [];
      let count = itemsRef.current.filter((item) => item.status !== 'error').length;
      for (const file of files) {
        if (!isSupported(file.type)) {
          refused.push(
            `${file.name || 'The file'}: only PNG, JPEG, WebP, GIF and PDF are accepted.`,
          );
          continue;
        }
        if (file.size > limits.maxFileMb * 1024 * 1024) {
          refused.push(`${file.name}: over ${limits.maxFileMb} MB.`);
          continue;
        }
        if (count >= limits.maxPerMessage) {
          refused.push(`${file.name}: at most ${limits.maxPerMessage} files per message.`);
          continue;
        }
        count += 1;
        nextKey.current += 1;
        const key = nextKey.current;
        const previewUrl =
          file.type.startsWith('image/') && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : null;
        if (previewUrl !== null) previews.current.add(previewUrl);
        setItems((list) => [
          ...list,
          {
            key,
            name: file.name || 'file',
            sizeBytes: file.size,
            contentType: file.type,
            previewUrl,
            status: 'uploading',
            attachment: null,
            error: null,
          },
        ]);
        upload(file, AttachmentDtoSchema).then(
          (attachment) => patch(key, { status: 'ready', attachment }),
          (error: unknown) => patch(key, { status: 'error', error: describeError(error) }),
        );
      }
      setNotices(refused);
    },
    [limits.maxFileMb, limits.maxPerMessage],
  );

  const remove = useCallback((key: number) => {
    const found = itemsRef.current.find((item) => item.key === key);
    if (found !== undefined) forget(found);
    setItems((list) => list.filter((item) => item.key !== key));
  }, []);

  const take = useCallback(() => {
    const ready = itemsRef.current.filter((item) => item.status === 'ready');
    // The thumbnails stay valid for a restore; only the tray is emptied.
    setItems((list) => list.filter((item) => item.status !== 'ready'));
    setNotices([]);
    return ready;
  }, []);

  const restore = useCallback((taken: readonly AttachmentItem[]) => {
    setItems((list) => [...taken, ...list]);
  }, []);

  return {
    items,
    notices,
    busy: items.some((item) => item.status === 'uploading'),
    readyIds: items.flatMap((item) => (item.attachment === null ? [] : [item.attachment.id])),
    maxFileMb: limits.maxFileMb,
    addFiles,
    remove,
    dismissNotices: () => setNotices([]),
    take,
    restore,
  };
}
