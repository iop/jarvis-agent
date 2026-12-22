import type { TaskStage } from '@jarvis/shared';
import { describe, expect, it } from 'vitest';
import { taskEvent } from '../../domain/index.js';
import { buildTestApp, type TestApp } from '../testing/build-test-app.js';

const TEXT = { title: 'Add the Read next block', body: '## What\nA carousel.' };
const ROOT = ['npm test'];
const FIXED = ['cd server && npm test', 'cd client && npm test', 'cd client && npm run build'];
const REASON = '`npm test` at the root fails: there is no package.json there (ENOENT).';

async function setup(stage: TaskStage = 'Implementing', approved: string[] | null = ROOT) {
  const app = buildTestApp();
  const seeded = await app.seed.task({ stage });
  if (approved !== null) {
    await app.uow.run((tx) =>
      tx.journal.append(
        taskEvent(seeded.task.id, 'checks_fixed', app.clock.now(), 'owner', {
          commands: approved,
          source: 'agents_md',
          cardId: 'm1',
        }),
      ),
    );
  }
  return { app, ...seeded, worker: app.identity.worker(seeded.task) };
}

const cards = (app: TestApp, threadId: string) =>
  app.messagesOf(threadId).filter((m) => m.kind === 'permission');

/** The request posts its card inside a transaction, so wait for it rather than guessing a tick. */
async function firstCard(app: TestApp, threadId: string) {
  for (let i = 0; i < 100; i += 1) {
    const found = cards(app, threadId)[0];
    if (found !== undefined) return found;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('no permission card appeared');
}

async function firstCardOf(app: TestApp, threadId: string, index: number) {
  for (let i = 0; i < 100; i += 1) {
    const found = cards(app, threadId)[index];
    if (found !== undefined) return found;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`no permission card #${index + 1} appeared`);
}

const permissionIdOf = (card: { body: unknown }): string =>
  String((card.body as Record<string, unknown>)['permissionId']);

const fixedRows = (app: TestApp) => app.db.tables.journal.filter((e) => e.type === 'checks_fixed');

describe('ProposeChecks — a corrected list after the spec (ADR-0022, amendment 2026-12-02)', () => {
  it('asks the owner with the old list, the new one and the reason, and runs nothing meanwhile', async () => {
    const { app, thread, task, worker } = await setup();

    const pending = app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON });
    const card = await firstCard(app, thread.id);

    expect(card).toMatchObject({
      taskId: task.id,
      body: {
        toolName: 'jarvis:update_checks',
        input: { origin: 'worker', reason: REASON, previous: ROOT, proposed: FIXED, added: FIXED },
      },
    });
    expect(String((card.body as Record<string, unknown>)['description'])).toContain(REASON);
    expect(fixedRows(app)).toHaveLength(1);
    expect(app.checkRunner.calls).toEqual([]);

    await app.answerPermission.execute(permissionIdOf(card), 'deny');
    await pending;
  });

  it('on approval freezes the new list as the worker’s, and open_pr runs it without following main', async () => {
    const { app, thread, worker } = await setup();
    // main's AGENTS.md still reads as the root command: a worker list must not be refreshed back.
    app.branchPublisher.baseFiles.set('AGENTS.md', '# AGENTS.md of main');
    app.repoInfo.parsed = ROOT;

    const pending = app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON });
    const card = await firstCard(app, thread.id);
    await app.answerPermission.execute(permissionIdOf(card), 'allow');

    await expect(pending).resolves.toEqual({ ok: true, commands: FIXED });
    expect(fixedRows(app).at(-1)).toMatchObject({
      actor: 'owner',
      data: { commands: FIXED, source: 'worker_proposed', previous: ROOT },
    });

    await app.openPr.execute(worker, TEXT);
    expect(app.checkRunner.calls[0]?.commands).toEqual(FIXED);
    expect(cards(app, thread.id)).toHaveLength(1);
  });

  it('on denial keeps the approved list and says so', async () => {
    const { app, thread, worker } = await setup();

    const pending = app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON });
    await app.answerPermission.execute(permissionIdOf(await firstCard(app, thread.id)), 'deny');

    await expect(pending).resolves.toMatchObject({ ok: false, reason: 'declined' });
    expect(fixedRows(app)).toHaveLength(1);
    expect(app.db.tables.journal.map((e) => e.type)).toContain('checks_refresh_denied');
  });

  it('works from Verifying, Reviewing and Fixing too', async () => {
    for (const stage of ['Verifying', 'Reviewing', 'Fixing'] as const) {
      const { app, thread, worker } = await setup(stage);
      const pending = app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON });
      await app.answerPermission.execute(permissionIdOf(await firstCard(app, thread.id)), 'allow');
      await expect(pending).resolves.toMatchObject({ ok: true });
    }
  });

  it('refuses before the spec is approved, with no card', async () => {
    const { app, thread, worker } = await setup('Context', null);

    await expect(
      app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON }),
    ).resolves.toMatchObject({ ok: false, reason: 'wrong_stage' });
    expect(cards(app, thread.id)).toEqual([]);
  });

  it('refuses when no list was ever approved', async () => {
    const { app, thread, worker } = await setup('Implementing', null);

    await expect(
      app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON }),
    ).resolves.toMatchObject({ ok: false, reason: 'no_checks_declared' });
    expect(cards(app, thread.id)).toEqual([]);
  });

  it('refuses a list that is empty once trimmed, with no card', async () => {
    const { app, thread, worker } = await setup();

    await expect(
      app.proposeChecks.execute(worker, { commands: ['  ', ' '], reason: REASON }),
    ).resolves.toMatchObject({ ok: false, reason: 'empty' });
    expect(cards(app, thread.id)).toEqual([]);
  });

  it('a second proposal approved after the first changed the list comes back stale', async () => {
    const { app, thread, worker } = await setup();
    const other = ['cd server && npm test'];

    const first = app.proposeChecks.execute(worker, { commands: FIXED, reason: REASON });
    const firstCard = await firstCardOf(app, thread.id, 0);
    const second = app.proposeChecks.execute(worker, { commands: other, reason: REASON });
    const secondCard = await firstCardOf(app, thread.id, 1);

    await app.answerPermission.execute(permissionIdOf(firstCard), 'allow');
    await app.answerPermission.execute(permissionIdOf(secondCard), 'allow');

    await expect(first).resolves.toEqual({ ok: true, commands: FIXED });
    await expect(second).resolves.toMatchObject({ ok: false, reason: 'stale' });
    expect(fixedRows(app).at(-1)?.data['commands']).toEqual(FIXED);
  });

  it('refuses the approved list itself, after trimming and duplicates', async () => {
    const { app, thread, worker } = await setup();

    await expect(
      app.proposeChecks.execute(worker, { commands: [' npm test', 'npm test'], reason: REASON }),
    ).resolves.toMatchObject({ ok: false, reason: 'unchanged' });
    expect(cards(app, thread.id)).toEqual([]);
  });
});
