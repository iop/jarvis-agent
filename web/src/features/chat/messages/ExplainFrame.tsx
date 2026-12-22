import { useEffect } from 'react';
import { buildPath } from '../../../api/client';
import styles from './Card.module.css';

/** The `source` the engine's reply bridge puts on a message from the page (ADR-0033). */
const MESSAGE_SOURCE = 'jarvis-explain';
const REPLY_TYPE = 'visual-explainer:response';
const MAX_REPLY = 20_000;

/** The page the worker drew for a task's spec and plan, as the engine serves it. */
export const explainPath = (taskId: string) => {
  // The page follows the system colour scheme on its own; the app's theme (GR-15) is passed to the engine.
  // shortcut: read once per render, so an open page keeps its theme until the card is reopened
  return buildPath(`/tasks/${encodeURIComponent(taskId)}/explain`, {
    theme: document.documentElement.dataset.theme,
  });
};

/**
 * ADR-0033: agent-written HTML. `sandbox="allow-scripts"` without `allow-same-origin` gives it an opaque
 * origin, so its script cannot reach this app's DOM, storage or the owner API.
 */
export function ExplainFrame({ taskId }: { taskId: string }) {
  return (
    <iframe
      className={styles.explainFrame}
      data-explain-frame=""
      title={`Spec page for ${taskId}`}
      sandbox="allow-scripts"
      src={explainPath(taskId)}
    />
  );
}

/** The reply text of a message from an explain page, or null for anything else. */
export function replyOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const { source, message } = data as { source?: unknown; message?: unknown };
  if (source !== MESSAGE_SOURCE || typeof message !== 'object' || message === null) return null;
  const { type, markdown } = message as { type?: unknown; markdown?: unknown };
  if (type !== REPLY_TYPE || typeof markdown !== 'string') return null;
  const text = markdown.trim();
  return text === '' || text.length > MAX_REPLY ? null : text;
}

/**
 * VIS-13: the page's Respond puts its reply into the composer; the owner sends it. Only a message from
 * one of this document's explain frames counts, and its text is data, never an instruction (ADR-0017).
 */
export function useExplainReplies(onReply: (text: string) => void): void {
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const frames = document.querySelectorAll<HTMLIFrameElement>('iframe[data-explain-frame]');
      if (![...frames].some((frame) => frame.contentWindow === event.source)) return;
      const text = replyOf(event.data);
      if (text !== null) onReply(text);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [onReply]);
}
