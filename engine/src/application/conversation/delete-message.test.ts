import { describe, expect, it } from 'vitest';
import { DomainError, type Message } from '../../domain/index.js';
import { NotFoundError } from '../errors.js';
import { buildTestApp } from '../testing/index.js';

const message = (patch: Partial<Message> & Pick<Message, 'id' | 'threadId'>): Message => ({
  taskId: null,
  kind: 'owner',
  body: { text: patch.id },
  at: '2026-01-01T00:00:00.000Z',
  answer: null,
  answeredAt: null,
  ...patch,
});

describe('DeleteMessage', () => {
  it('removes one message of any kind, leaves the others and tells the thread', async () => {
    const app = buildTestApp();
    const thread = await app.seed.thread();
    await app.uow.run(async (tx) => {
      await tx.messages.add(message({ id: 'm-owner', threadId: thread.id }));
      await tx.messages.add(message({ id: 'm-jarvis', threadId: thread.id, kind: 'jarvis' }));
      await tx.messages.add(message({ id: 'm-system', threadId: thread.id, kind: 'system' }));
    });
    app.clearEffects();

    for (const id of ['m-owner', 'm-jarvis', 'm-system']) {
      await app.deleteMessage.execute({ threadId: thread.id, messageId: id });
    }

    expect(await app.uow.run((tx) => tx.messages.listByThread(thread.id))).toEqual([]);
    expect(app.events.published).toContainEqual({ type: 'thread', id: thread.id });
  });

  it('answers not found for an unknown message and for one of another thread', async () => {
    const app = buildTestApp();
    const one = await app.seed.thread();
    const two = await app.seed.thread();
    await app.uow.run((tx) => tx.messages.add(message({ id: 'm-1', threadId: one.id })));

    await expect(
      app.deleteMessage.execute({ threadId: one.id, messageId: 'm-missing' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      app.deleteMessage.execute({ threadId: two.id, messageId: 'm-1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await app.uow.run((tx) => tx.messages.get('m-1'))).not.toBeNull();
  });

  it('refuses a card nobody answered, and allows it once answered', async () => {
    const app = buildTestApp();
    const thread = await app.seed.thread();
    await app.uow.run((tx) =>
      tx.messages.add(message({ id: 'm-card', threadId: thread.id, kind: 'question' })),
    );

    const error = await app.deleteMessage
      .execute({ threadId: thread.id, messageId: 'm-card' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as Error).message).toBe('Answer or dismiss this card first');

    await app.uow.run((tx) =>
      tx.messages.save(
        message({
          id: 'm-card',
          threadId: thread.id,
          kind: 'question',
          answer: { text: 'ok' },
          answeredAt: '2026-01-01T00:01:00.000Z',
        }),
      ),
    );
    await app.deleteMessage.execute({ threadId: thread.id, messageId: 'm-card' });
    expect(await app.uow.run((tx) => tx.messages.get('m-card'))).toBeNull();
  });

  it('never hands a deleted queued owner message to the worker', async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task({ stage: 'Implementing' });
    await app.uow.run((tx) =>
      tx.messages.add(
        message({
          id: 'm-q',
          threadId: thread.id,
          taskId: task.id,
          body: { text: 'continue here', delivery: 'queued' },
        }),
      ),
    );
    expect(await app.uow.run((tx) => tx.messages.queuedWorkerInput(task.id))).toHaveLength(1);

    await app.deleteMessage.execute({ threadId: thread.id, messageId: 'm-q' });

    expect(await app.uow.run((tx) => tx.messages.queuedWorkerInput(task.id))).toEqual([]);
  });
});
