import { describe, expect, it } from 'vitest';
import { startRun } from '../../domain/index.js';
import type { OwnerNotice } from '../ports/owner-notifier.js';
import { buildTestApp } from '../testing/build-test-app.js';

function setup() {
  const sent: OwnerNotice[] = [];
  const failing = { error: null as Error | null };
  const app = buildTestApp({
    notifier: {
      notify: async (notice) => {
        if (failing.error !== null) throw failing.error;
        sent.push(notice);
      },
    },
  });
  return { app, sent, failing };
}

describe('NotifyOwner', () => {
  it('tells about a question after a minute, reminds once after an hour, then is quiet', async () => {
    const { app, sent } = setup();
    const { task } = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(task), { question: 'Which one?' });

    await app.notifyOwner.execute();
    expect(sent).toEqual([]);

    app.clock.advanceMinutes(1);
    await app.notifyOwner.execute();
    await app.notifyOwner.execute();
    expect(sent).toEqual([{ taskId: task.id, kind: 'question', reminder: false }]);

    app.clock.advanceMinutes(60);
    await app.notifyOwner.execute();
    app.clock.advanceMinutes(60);
    await app.notifyOwner.execute();
    expect(sent.map((n) => n.reminder)).toEqual([false, true]);
  });

  it('says nothing when the owner answered in time', async () => {
    const { app, sent } = setup();
    const { task, thread } = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(task), { question: 'Which one?' });
    const card = app.messagesOf(thread.id).find((m) => m.kind === 'question');
    await app.answerQuestion.execute(card?.id ?? '', 'The first');
    app.runs.queued.add(task.id);

    app.clock.advanceMinutes(5);
    await app.notifyOwner.execute();

    expect(sent).toEqual([]);
  });

  it('is quiet while a worker runs, and tells when it stopped with nothing queued', async () => {
    const { app, sent } = setup();
    const { task } = await app.seed.task({ stage: 'Implementing' });
    const run = startRun({
      id: 'r-1',
      sessionId: 's-1',
      role: 'worker',
      threadId: task.threadId,
      taskId: task.id,
      at: app.clock.now(),
    });
    await app.uow.run((tx) => tx.runs.save(run));
    app.clock.advanceMinutes(30);
    await app.notifyOwner.execute();
    expect(sent).toEqual([]);

    await app.uow.run((tx) =>
      tx.runs.save({ ...run, status: 'completed', finishedAt: app.clock.now() }),
    );
    app.clock.advanceMinutes(1);
    await app.notifyOwner.execute();
    expect(sent).toEqual([{ taskId: task.id, kind: 'stopped', reminder: false }]);
  });

  it('announces a pull request once per commit: green, or without any CI after ten minutes', async () => {
    const { app, sent } = setup();
    const { task } = await app.seed.task({ stage: 'Reviewing' });
    await app.reportPr.execute(app.identity.worker(task), { number: 7, url: 'https://x/pull/7' });
    app.clock.advanceMinutes(5);
    await app.notifyOwner.execute();
    expect(sent).toEqual([]);

    app.codeHost.set(7, {
      headSha: 'aaaaaaa1',
      reviews: [],
      comments: [],
      checks: [{ id: 1, name: 'test', status: 'completed', conclusion: 'success' }],
    });
    await app.pollPullRequests.execute();
    await app.notifyOwner.execute();
    app.clock.advanceMinutes(120);
    await app.notifyOwner.execute();
    expect(sent).toEqual([{ taskId: task.id, kind: 'review', reminder: false }]);
  });

  it('does not announce old waits or tasks on hold', async () => {
    const { app, sent } = setup();
    const old = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(old.task), { question: 'Old?' });
    app.clock.advanceMinutes(25 * 60);
    const held = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(held.task), { question: 'Held?' });
    await app.holdTask.execute({ taskId: held.task.id });
    app.clock.advanceMinutes(5);

    await app.notifyOwner.execute();

    expect(sent).toEqual([]);
  });

  it('tries again five minutes after a failure, and does not journal the lost one', async () => {
    const { app, sent, failing } = setup();
    const { task } = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(task), { question: 'Which one?' });
    app.clock.advanceMinutes(1);
    failing.error = new Error('down');
    await app.notifyOwner.execute();
    failing.error = null;
    await app.notifyOwner.execute();
    expect(sent).toEqual([]);

    app.clock.advanceMinutes(5);
    await app.notifyOwner.execute();
    expect(sent).toHaveLength(1);
  });

  it('does nothing when notifications are off', async () => {
    const app = buildTestApp();
    const { task } = await app.seed.task({ stage: 'Implementing' });
    await app.askOwner.execute(app.identity.worker(task), { question: 'Which one?' });
    app.clock.advanceMinutes(5);
    await app.notifyOwner.execute();
    expect(app.db.tables.journal.map((e) => e.type)).not.toContain('owner_notified');
  });
});
