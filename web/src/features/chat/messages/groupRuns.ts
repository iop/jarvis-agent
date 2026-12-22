import type { MessageDto } from '@jarvis/shared';

/** The part of a run the grouping needs; a `RunDto` satisfies it. */
export interface RunSpan {
  id: string;
  role: string;
  startedAt: string;
  endedAt: string | null;
}

export type FeedItem =
  | { type: 'message'; message: MessageDto }
  | { type: 'run'; runId: string; durationMs: number; messages: MessageDto[] };

const FOLDABLE = new Set<MessageDto['kind']>(['jarvis', 'system']);

/**
 * GR-9: folds what a finished dispatcher run wrote into `Worked for <duration>` items. Messages
 * carry no run id, so a message belongs to the run whose time span contains its `createdAt`. The
 * feed order never changes: a fold holds only a contiguous block of Jarvis or system messages that
 * sit inside the run's window and before the run's last Jarvis text. Anything that breaks a block
 * (a card, an owner message, the kept last answer) stays in place, and so does everything after the
 * answer. A run split by a card gets one fold per block. A block is never empty, so a run with
 * nothing to fold leaves the feed unchanged.
 */
export function groupRuns(messages: MessageDto[], runs: RunSpan[]): FeedItem[] {
  const spans = runs
    .filter((run) => run.role === 'dispatcher' && run.endedAt !== null)
    .map((run) => ({
      id: run.id,
      start: Date.parse(run.startedAt),
      end: Date.parse(run.endedAt as string),
    }))
    .filter((span) => Number.isFinite(span.start) && Number.isFinite(span.end));

  const spanOf = (message: MessageDto) => {
    if (!FOLDABLE.has(message.kind)) return undefined;
    const at = Date.parse(message.createdAt);
    return spans.find((span) => at >= span.start && at <= span.end);
  };

  // Index of each run's last Jarvis text: it stays visible, and nothing after it folds.
  const lastText = new Map<string, number>();
  messages.forEach((message, index) => {
    const span = spanOf(message);
    if (span && message.kind === 'jarvis') lastText.set(span.id, index);
  });

  const items: FeedItem[] = [];
  let open: Extract<FeedItem, { type: 'run' }> | null = null;
  messages.forEach((message, index) => {
    const span = spanOf(message);
    const last = span ? lastText.get(span.id) : undefined;
    if (!span || last === undefined || index >= last) {
      open = null;
      items.push({ type: 'message', message });
      return;
    }
    if (open?.runId !== span.id) {
      open = { type: 'run', runId: span.id, durationMs: span.end - span.start, messages: [] };
      items.push(open);
    }
    open.messages.push(message);
  });
  return items;
}
