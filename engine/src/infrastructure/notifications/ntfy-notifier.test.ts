import { describe, expect, it, vi } from 'vitest';
import { NtfyNotifier } from './ntfy-notifier.js';

const URL_WITH_TOPIC = 'https://ntfy.example/secret-topic-123';

describe('NtfyNotifier', () => {
  it('posts which task waits and for what', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    await new NtfyNotifier(URL_WITH_TOPIC, send).notify({
      taskId: 'T-7',
      kind: 'question',
      reminder: true,
    });
    expect(send).toHaveBeenCalledWith(
      URL_WITH_TOPIC,
      expect.objectContaining({
        method: 'POST',
        body: 'T-7: the worker has a question for you',
        headers: { Title: 'Jarvis: still waiting' },
      }),
    );
  });

  it.each([
    ['a refusal', () => Promise.resolve({ ok: false, status: 429 }), /HTTP 429/],
    [
      'a network error',
      () => Promise.reject(new Error(`no ${URL_WITH_TOPIC}`)),
      /did not complete/,
    ],
  ])('rejects on %s without the topic', async (_, send, message) => {
    const error = await new NtfyNotifier(URL_WITH_TOPIC, send)
      .notify({ taskId: 'T-7', kind: 'review', reminder: false })
      .catch((e: unknown) => e);
    expect((error as Error).message).toMatch(message);
    expect(String((error as Error).stack)).not.toContain('secret-topic');
  });
});
