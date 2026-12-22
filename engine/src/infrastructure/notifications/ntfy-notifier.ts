import type {
  NoticeKind,
  OwnerNotice,
  OwnerNotifier,
} from '../../application/ports/owner-notifier.js';

const TIMEOUT_MS = 5000;

const TEXT: Record<NoticeKind, string> = {
  approval: 'the spec waits for your approval',
  question: 'the worker has a question for you',
  permission: 'a permission waits for your answer',
  stopped: 'the worker stopped, nothing moves the task on without you',
  review: 'the pull request is ready for you',
  failed: 'the task failed',
};

export type NtfyFetch = (
  url: string,
  init: { method: 'POST'; body: string; headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number }>;

/** POST to an ntfy topic URL. Whoever knows the topic can read it, so no error thrown here contains it. */
export class NtfyNotifier implements OwnerNotifier {
  constructor(
    private readonly url: string,
    private readonly fetchFn: NtfyFetch = fetch,
  ) {}

  async notify({ taskId, kind, reminder }: OwnerNotice): Promise<void> {
    let status: number;
    try {
      const response = await this.fetchFn(this.url, {
        method: 'POST',
        body: `${taskId}: ${TEXT[kind]}`,
        headers: { Title: reminder ? 'Jarvis: still waiting' : 'Jarvis' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return;
      status = response.status;
    } catch (error) {
      // eslint-disable-next-line preserve-caught-error -- a fetch error quotes the URL, which is the secret
      throw new Error(
        `request did not complete (${error instanceof Error ? error.name : 'error'})`,
      );
    }
    throw new Error(`ntfy answered HTTP ${status}`);
  }
}
