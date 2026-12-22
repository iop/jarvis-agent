import type { MessageDto } from '@jarvis/shared';
import type { FeedItem } from './groupRuns';

/** A feed item, or a block of consecutive system lines (GR-22). */
export type FeedEntry = FeedItem | { type: 'system'; messages: MessageDto[] };

const SOURCE_LABEL = { ci: 'CI', review: 'Review' } as const;

/** Automatic lines: `system` messages and the CI and review notes that arrive as owner messages. */
export function isSystemLine(message: MessageDto): boolean {
  return message.kind === 'system' || (message.kind === 'owner' && message.body.source !== 'owner');
}

const ERROR_LINE = /^(could not|failed|unable to|cannot)\b|\bexpired\b/i;

/** Failure notices (`Could not start the run: …`, an expired login) read as errors, not as updates. */
export function isErrorLine(message: MessageDto): boolean {
  return message.kind === 'system' && ERROR_LINE.test(message.body.text);
}

/** Plain text of a system line; never HTML (SEC-03). */
export function systemLineText(message: MessageDto): string {
  if (message.kind === 'owner' && message.body.source !== 'owner') {
    return `${SOURCE_LABEL[message.body.source]}: ${message.body.text}`;
  }
  return message.kind === 'system' ? message.body.text : '';
}

/**
 * Collapses runs of consecutive top-level system messages into one group. Order is kept: only
 * neighbours merge, so a card, an owner message or a fold between two system lines keeps them apart.
 */
export function groupSystem(items: FeedItem[]): FeedEntry[] {
  const entries: FeedEntry[] = [];
  for (const item of items) {
    if (item.type === 'message' && isSystemLine(item.message)) {
      const last = entries.at(-1);
      if (last?.type === 'system') last.messages.push(item.message);
      else entries.push({ type: 'system', messages: [item.message] });
    } else {
      entries.push(item);
    }
  }
  return entries;
}

/** One system line, or a run of identical neighbours shown once: the latest message and how many there were. */
export interface SystemRun {
  message: MessageDto;
  count: number;
}

/**
 * Consecutive system lines with the same text become one entry with a count and the latest message,
 * so a retry loop cannot flood the feed. Only neighbours merge; order is kept.
 */
export function collapseRepeats(messages: readonly MessageDto[]): SystemRun[] {
  const runs: SystemRun[] = [];
  for (const message of messages) {
    const last = runs.at(-1);
    if (last !== undefined && systemLineText(last.message) === systemLineText(message)) {
      last.message = message;
      last.count += 1;
    } else {
      runs.push({ message, count: 1 });
    }
  }
  return runs;
}
