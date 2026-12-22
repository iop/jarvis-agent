import { ThreadDetailDtoSchema, ThreadDtoSchema } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { NotFoundError } from '../errors.js';
import { buildTestApp, createTaskInNewThread } from '../testing/index.js';

describe('GetThreads / GetThread', () => {
  it('lists threads waiting for the owner first, then by last activity, in the shared shape', async () => {
    const app = buildTestApp({ realRuns: true });
    const quiet = await app.seed.thread('Quiet');
    app.clock.advanceMinutes(1);
    const { thread: working, taskId } = await createTaskInNewThread(app);
    app.clock.advanceMinutes(1);
    const newest = await app.seed.thread('Newest');
    app.clock.advanceMinutes(1);
    const token = app.runner.forTask(taskId)?.spec.runToken ?? '';
    await app.askOwner.execute(app.resolveRunIdentity.execute(token), {
      question: 'Which database?',
      options: ['postgres', 'sqlite'],
    });

    const threads = z.array(ThreadDtoSchema).parse(await app.getThreads.execute());

    expect(threads.map((t) => t.id)).toEqual([working.id, newest.id, quiet.id]);
    expect(threads[0]).toMatchObject({
      taskId,
      stage: 'Blocked',
      waitingForOwner: true,
      prNumber: null,
      prUrl: null,
    });
    expect(threads[0]).toMatchObject({ repo: 'acme/app', branch: expect.any(String) });
    expect(threads[1]).toMatchObject({
      taskId: null,
      stage: null,
      waitingForOwner: false,
      repo: null,
      branch: null,
    });
  });

  it("flags a thread and its task as working while the task's worker runs", async () => {
    const app = buildTestApp({ realRuns: true });
    const { thread, taskId } = await createTaskInNewThread(app);

    expect((await app.getThreads.execute())[0]).toMatchObject({ taskId, working: true });
    expect(await app.getThread.execute(thread.id)).toMatchObject({ working: true });
    expect((await app.getTasks.execute())[0]).toMatchObject({ id: taskId, working: true });

    await app.cancelTask.execute({ taskId });
    expect((await app.getThreads.execute())[0]).toMatchObject({ taskId, working: false });
    expect((await app.getTasks.execute())[0]).toMatchObject({ id: taskId, working: false });
  });

  it('stops waiting once the card is answered, and shows a finished task on its thread', async () => {
    const app = buildTestApp({ realRuns: true });
    const { taskId } = await createTaskInNewThread(app);
    const token = app.runner.forTask(taskId)?.spec.runToken ?? '';
    const { cardId } = await app.askOwner.execute(app.resolveRunIdentity.execute(token), {
      question: 'Which database?',
    });
    expect((await app.getThreads.execute())[0]?.waitingForOwner).toBe(true);

    await app.answerQuestion.execute(cardId, 'postgres');
    expect((await app.getThreads.execute())[0]).toMatchObject({
      waitingForOwner: false,
      stage: 'Context',
    });

    await app.cancelTask.execute({ taskId });
    expect(ThreadDtoSchema.parse((await app.getThreads.execute())[0])).toMatchObject({
      taskId,
      stage: 'Cancelled',
      waitingForOwner: false,
    });
  });

  it('does not wait on the open card of a cancelled task: it takes no answer', async () => {
    const app = buildTestApp({ realRuns: true });
    const { taskId } = await createTaskInNewThread(app);
    const token = app.runner.forTask(taskId)?.spec.runToken ?? '';
    await app.askOwner.execute(app.resolveRunIdentity.execute(token), { question: 'Which one?' });

    await app.cancelTask.execute({ taskId });
    expect((await app.getThreads.execute())[0]).toMatchObject({ waitingForOwner: false });
    expect((await app.getOverview.execute()).waitingForOwner).toBe(0);
  });

  it('returns a thread with its messages, the dispatcher session and the busy flag', async () => {
    const app = buildTestApp({ realRuns: true });
    const thread = await app.seed.thread('Ask about Notion');
    expect(ThreadDetailDtoSchema.parse(await app.getThread.execute(thread.id))).toMatchObject({
      dispatcherSessionId: null,
      dispatcherBusy: false,
      activeRun: null,
      messages: [],
    });

    await app.postOwnerMessage.execute({ threadId: thread.id, text: 'What does Notion say?' });
    app.clock.advanceMinutes(1);
    await app.runner.forThread(thread.id, 'dispatcher')?.emit({
      kind: 'text',
      payload: { text: 'Looking it up' },
    });

    const detail = ThreadDetailDtoSchema.parse(await app.getThread.execute(thread.id));
    expect(detail).toMatchObject({ id: thread.id, dispatcherBusy: true, taskId: null });
    expect(detail.dispatcherSessionId).toMatch(/^s-/);
    expect(detail.activeRun).toMatchObject({
      role: 'dispatcher',
      taskId: null,
      note: 'Looking it up',
      tool: null,
    });
    expect(detail.messages).toMatchObject([
      {
        kind: 'owner',
        body: { text: 'What does Notion say?', delivery: 'delivered', source: 'owner' },
      },
    ]);
  });

  it('names the subagent a worker run is waiting on, and forgets it once it returns', async () => {
    const app = buildTestApp({ realRuns: true });
    const { thread, taskId } = await createTaskInNewThread(app);
    const run = app.runner.forTask(taskId);
    await run?.emit({
      kind: 'tool_use',
      payload: {
        toolUseId: 'tu-1',
        name: 'Agent',
        input: { subagent_type: 'implementer', description: 'L1 lane' },
      },
    });
    const startedAt = app.clock.now();
    await run?.emit({ kind: 'text', parentToolUseId: 'tu-1', payload: { text: 'inside' } });

    const during = ThreadDetailDtoSchema.parse(await app.getThread.execute(thread.id));
    expect(during.activeRun?.subagent).toEqual({ name: 'implementer', startedAt });

    await run?.emit({
      kind: 'tool_result',
      payload: { toolUseId: 'tu-1', content: 'done', isError: false },
    });
    const after = ThreadDetailDtoSchema.parse(await app.getThread.execute(thread.id));
    expect(after.activeRun?.subagent).toBeNull();
  });

  it('lists every message of a task thread in order, cards with their answers', async () => {
    const app = buildTestApp({ realRuns: true });
    const { thread, taskId } = await createTaskInNewThread(app);
    const token = app.runner.forTask(taskId)?.spec.runToken ?? '';
    const { cardId } = await app.askOwner.execute(app.resolveRunIdentity.execute(token), {
      question: 'Which database?',
      options: ['postgres'],
    });
    app.clock.advanceMinutes(2);
    await app.answerQuestion.execute(cardId, 'postgres');

    const detail = ThreadDetailDtoSchema.parse(await app.getThread.execute(thread.id));

    expect(detail.messages.map((m) => m.kind)).toContain('status');
    const card = detail.messages.find((m) => m.kind === 'question');
    expect(card).toMatchObject({
      answer: { text: 'postgres' },
      body: { question: 'Which database?', options: ['postgres'] },
    });
    expect(card?.answeredAt).not.toBeNull();
    expect(detail).toMatchObject({ taskId, stage: 'Context', waitingForOwner: false });
  });

  it('rejects an unknown thread', async () => {
    const app = buildTestApp();
    await expect(app.getThread.execute('nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('thread repo and branch', () => {
  it("shows the task's own target repo instead of the configured default", async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task({ targetRepo: { owner: 'other', name: 'lib' } });

    expect((await app.getThreads.execute())[0]).toMatchObject({
      id: thread.id,
      repo: 'other/lib',
      branch: task.branch,
    });
  });

  it('falls back to the configured default repo for a task without a target repo', async () => {
    const app = buildTestApp();
    await app.seed.task();

    expect((await app.getThreads.execute())[0]?.repo).toBe('acme/app');
  });

  it('has no repo when the task has none and no default is configured', async () => {
    const app = buildTestApp();
    app.repos.default = null;
    const { task } = await app.seed.task();

    expect((await app.getThreads.execute())[0]).toMatchObject({ repo: null, branch: task.branch });
  });

  it('has no repo and no branch for a thread without a task, even with a default configured', async () => {
    const app = buildTestApp();
    const thread = await app.seed.thread('Chat only');

    expect(await app.getThread.execute(thread.id)).toMatchObject({ repo: null, branch: null });
  });

  it('returns the same repo and branch from the detail query as from the list', async () => {
    const app = buildTestApp();
    const { thread } = await app.seed.task({ targetRepo: { owner: 'other', name: 'lib' } });

    const [row] = await app.getThreads.execute();
    const detail = await app.getThread.execute(thread.id);

    expect(detail.repo).toBe('other/lib');
    expect({ repo: detail.repo, branch: detail.branch }).toEqual({
      repo: row?.repo,
      branch: row?.branch,
    });
  });

  it('uses the configured default in the detail query when the task has no target repo', async () => {
    const app = buildTestApp();
    const { thread, task } = await app.seed.task();

    expect(await app.getThread.execute(thread.id)).toMatchObject({
      repo: 'acme/app',
      branch: task.branch,
    });
  });

  it('shows the check branch of a ui_check task', async () => {
    const app = buildTestApp();
    const { task } = await app.seed.task({
      kind: 'ui_check',
      pr: { number: 7, url: 'https://github.com/acme/app/pull/7' },
    });

    expect((await app.getThreads.execute())[0]?.branch).toBe(task.branch);
    expect(task.branch).toMatch(/^jarvis-check\//);
  });
});
