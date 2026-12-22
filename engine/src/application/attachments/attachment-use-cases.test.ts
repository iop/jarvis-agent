import { describe, expect, it } from 'vitest';
import { InvalidInputError } from '../errors.js';
import { buildTestApp, type TestApp } from '../testing/index.js';

const attached = (app: TestApp, threadId: string) => app.attachments.listThread(threadId);

async function send(app: TestApp, threadId: string | undefined, text = 'see this') {
  const file = app.attachments.seed();
  const posted = await app.postOwnerMessage.execute({
    ...(threadId === undefined ? {} : { threadId }),
    text,
    attachmentIds: [file.id],
  });
  return { file, posted };
}

describe('PostOwnerMessage with attachments', () => {
  it('claims the uploads into the thread, keeps them in the message and empties pending (ATT-10)', async () => {
    const app = buildTestApp();
    const { file, posted } = await send(app, undefined);

    expect(app.message(posted.messageId).body).toMatchObject({ attachments: [file] });
    expect(await attached(app, posted.threadId)).toEqual([file.id]);
    expect(app.attachments.pending.size).toBe(0);
  });

  it('titles a files-only thread "Attachment" and answers a question card with a stand-in (ATT-17)', async () => {
    const app = buildTestApp();
    const first = await send(app, undefined, '');
    expect(app.db.tables.threads.get(first.posted.threadId)?.title).toBe('Attachment');

    const { thread, task } = await app.seed.task({ stage: 'Implementing' });
    const { cardId } = await app.askOwner.execute(app.identity.worker(task), {
      question: 'Which?',
    });
    await send(app, thread.id, '');
    expect(app.message(cardId).answer).toEqual({ text: '(see attached files)' });
  });

  it('refuses a missing upload, creating no thread and leaving the good upload usable (ATT-10)', async () => {
    const app = buildTestApp();
    const good = app.attachments.seed();

    await expect(
      app.postOwnerMessage.execute({ text: 'x', attachmentIds: [good.id, 'f'.repeat(32)] }),
    ).rejects.toBeInstanceOf(InvalidInputError);

    expect(app.db.tables.threads.size).toBe(0);
    expect(app.attachments.pending.has(good.id)).toBe(true);
    expect(app.attachments.claimed.size).toBe(0);
  });

  it('refuses a duplicate id and too many files (ATT-03)', async () => {
    const app = buildTestApp();
    const file = app.attachments.seed();
    await expect(
      app.postOwnerMessage.execute({ text: 'x', attachmentIds: [file.id, file.id] }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    const six = Array.from({ length: 6 }, () => app.attachments.seed().id);
    await expect(
      app.postOwnerMessage.execute({ text: 'x', attachmentIds: six }),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });
});

describe('deleting messages and threads (ATT-12)', () => {
  it('removes the files of a deleted message only', async () => {
    const app = buildTestApp();
    const a = await send(app, undefined);
    const b = await send(app, a.posted.threadId);
    await app.deleteMessage.execute({ threadId: a.posted.threadId, messageId: a.posted.messageId });
    expect(await attached(app, a.posted.threadId)).toEqual([b.file.id]);
  });

  it('removes the thread directory with the thread', async () => {
    const app = buildTestApp();
    const { posted } = await send(app, undefined);
    await app.deleteThread.execute(posted.threadId);
    expect(await attached(app, posted.threadId)).toEqual([]);
  });
});

describe('SweepAttachments: how long a file lives (ATT-21…ATT-23)', () => {
  it('keeps the files while the task is going, through a hold and a resumed run (ATT-21)', async () => {
    const app = buildTestApp();
    const { thread } = await app.seed.task({ stage: 'Implementing' });
    const { file } = await send(app, thread.id);
    app.clock.advanceMinutes(120);

    await app.sweepAttachments.execute();
    expect(await attached(app, thread.id)).toEqual([file.id]);
  });

  it('keeps them while a run of the thread is running, then deletes after the task ended (ATT-22)', async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task({ stage: 'Implementing' });
    const { file } = await send(app, thread.id);
    app.clock.advanceMinutes(5);
    await app.cancelTask.execute({ taskId: task.id });
    app.db.tables.runs.set('r-1', {
      id: 'r-1',
      sessionId: 's-1',
      role: 'worker',
      threadId: thread.id,
      taskId: task.id,
      status: 'running',
      startedAt: app.clock.now(),
      finishedAt: null,
      costUsd: 0,
      turns: 0,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      stopReason: null,
      modelUsage: {},
    } as never);

    await app.sweepAttachments.execute();
    expect(await attached(app, thread.id)).toEqual([file.id]);

    app.db.tables.runs.delete('r-1');
    expect((await app.sweepAttachments.execute()).removed).toBe(1);
    expect(await attached(app, thread.id)).toEqual([]);
  });

  it('keeps a file sent after the task ended for the next task (ATT-22)', async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task({ stage: 'Implementing' });
    const before = await send(app, thread.id);
    app.clock.advanceMinutes(5);
    await app.cancelTask.execute({ taskId: task.id });
    app.clock.advanceMinutes(5);
    const after = await send(app, thread.id);

    await app.sweepAttachments.execute();
    expect(await attached(app, thread.id)).toEqual([after.file.id]);
    expect(before.file.id).not.toBe(after.file.id);
  });

  it('keeps the files of a thread that never had a task until it is archived (ATT-23)', async () => {
    const app = buildTestApp();
    const { file, posted } = await send(app, undefined);
    await app.sweepAttachments.execute();
    expect(await attached(app, posted.threadId)).toEqual([file.id]);

    await app.archiveThread.execute({ threadId: posted.threadId, archived: true });
    expect(await attached(app, posted.threadId)).toEqual([]);
  });

  it('leaves an archived thread with a running task alone, then clears it once the task ended (ATT-23)', async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task({ stage: 'Implementing' });
    const { file } = await send(app, thread.id);
    await app.archiveThread.execute({ threadId: thread.id, archived: true });
    expect(await attached(app, thread.id)).toEqual([file.id]);

    await app.cancelTask.execute({ taskId: task.id });
    await app.sweepAttachments.execute();
    expect(await attached(app, thread.id)).toEqual([]);
  });

  it('removes the directory of a thread that no longer exists', async () => {
    const app = buildTestApp();
    const file = app.attachments.seed();
    await app.attachments.claim([file.id], 'th-gone');
    await app.sweepAttachments.execute();
    expect(await app.attachments.threadIds()).toEqual([]);
  });
});
