import {
  useEffect,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Icon } from '../../components/Icon';
import { AttachmentTray } from './AttachmentTray';
import type { AttachmentsApi } from './useAttachments';
import styles from './Composer.module.css';
import { useVoiceInput } from './useVoiceInput';

interface ComposerProps {
  value: string;
  onValueChange: (value: string) => void;
  /** May return a promise; a rejection puts the text and the files back so nothing is lost (ATT-04). */
  onSend: (text: string, attachmentIds?: string[]) => void | Promise<unknown>;
  /** ATT-01: paste, pick and (through `DropZone`) drop files; absent, the composer takes text only. */
  attachments?: AttachmentsApi;
  /** Engine unreachable: input and button are disabled and the reason is shown. */
  offline: boolean;
  /** Budget exhausted: input stays active, a note explains that new tasks queue. */
  paused: boolean;
  /** The dispatcher is handling a message. */
  thinking?: boolean;
  large?: boolean;
  placeholder?: string;
  /** Controls beside the send button, e.g. the task's model selector (GR-12). */
  tools?: ReactNode;
  /** DSP-10: why a message may wait; replaces the key hint inside the box (GR-22). */
  queueHint?: string | null;
}

export function Composer({
  value,
  onValueChange,
  onSend,
  attachments,
  offline,
  paused,
  thinking = false,
  large = false,
  placeholder = 'Write a message…',
  tools = null,
  queueHint = null,
}: ComposerProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const hasFiles = (attachments?.readyIds.length ?? 0) > 0;
  const uploading = attachments?.busy ?? false;
  const canSend = !offline && !uploading && (value.trim() !== '' || hasFiles);

  // The voice callback runs later, so it reads the latest text from a ref, not from a stale render.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const voice = useVoiceInput((text) => {
    const current = latest.current;
    const joined = current === '' || /\s$/.test(current) ? `${current}${text}` : `${current} ${text}`;
    latest.current = joined;
    onValueChange(joined);
  });

  const submit = () => {
    const text = value.trim();
    if (!canSend) return;
    const taken = attachments?.take() ?? [];
    const ids = taken.flatMap((item) => (item.attachment === null ? [] : [item.attachment.id]));
    onValueChange('');
    const result = ids.length === 0 ? onSend(text) : onSend(text, ids);
    if (result instanceof Promise) {
      result.catch(() => {
        onValueChange(text);
        attachments?.restore(taken);
      });
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (attachments === undefined) return;
    const files = [...event.clipboardData.files];
    if (files.length === 0) return;
    // Text that came along with the files is not pasted; the files are the point.
    event.preventDefault();
    attachments.addFiles(files);
  };

  // Clicking the bar's empty space puts the caret in the field, like clicking the frame.
  const focusInput = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget && !(event.target instanceof HTMLParagraphElement)) {
      return;
    }
    event.preventDefault();
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  const hint = queueHint ?? 'Enter — send, Shift+Enter — new line';

  return (
    <div className={`${styles.composer} ${large ? styles.large : ''}`}>
      {thinking ? (
        <p role="status" className={styles.thinking}>
          Jarvis is thinking…
        </p>
      ) : null}
      {offline ? (
        <p role="alert" className={styles.offline}>
          Engine offline — messages can&apos;t be sent
        </p>
      ) : null}
      {paused ? (
        <p className={styles.note}>
          Daily budget reached. You can keep writing; new tasks wait in the queue until the limit
          resets.
        </p>
      ) : null}
      <div className={styles.box}>
        <textarea
          ref={input}
          className={styles.input}
          name="message"
          aria-label="Message"
          placeholder={placeholder}
          rows={large ? 4 : 2}
          value={value}
          disabled={offline}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        {attachments === undefined ? null : <AttachmentTray attachments={attachments} />}
        <div className={styles.bar} onMouseDown={focusInput}>
          <p className={styles.hint} data-queue={queueHint !== null || undefined} title={hint}>
            {hint}
          </p>
          {tools}
          {voice.supported ? (
            <div role="group" aria-label="Dictation language" className={styles.langs}>
              {voice.languages.map((language) => (
                <button
                  key={language.code}
                  type="button"
                  className={styles.lang}
                  aria-label={language.label}
                  aria-pressed={voice.lang === language.code}
                  disabled={offline || voice.listening}
                  onClick={() => voice.chooseLang(language.code)}
                >
                  {language.short}
                </button>
              ))}
            </div>
          ) : null}
          {voice.supported ? (
            <button
              type="button"
              className={styles.mic}
              aria-label={voice.listening ? 'Stop dictation' : 'Dictate message'}
              aria-pressed={voice.listening}
              disabled={offline}
              onClick={voice.toggle}
            >
              <Icon name="mic" size="sm" />
            </button>
          ) : null}
          {voice.error ? (
            <p role="alert" className={styles.voiceError}>
              Voice input failed: {voice.error}
            </p>
          ) : null}
          {attachments === undefined ? null : (
            <>
              <input
                ref={fileInput}
                type="file"
                hidden
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                onChange={(event) => {
                  attachments.addFiles([...(event.target.files ?? [])]);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                className={styles.attach}
                aria-label="Attach files"
                title="Attach images or PDF files"
                disabled={offline}
                onClick={() => fileInput.current?.click()}
              >
                <Icon name="paperclip" size="sm" />
              </button>
            </>
          )}
          <button
            type="button"
            className={styles.send}
            aria-label="Send"
            title="Send"
            disabled={!canSend}
            onClick={submit}
          >
            <Icon name="send" size="sm" />
          </button>
        </div>
      </div>
    </div>
  );
}
