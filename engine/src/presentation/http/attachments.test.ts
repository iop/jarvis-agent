import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from '../../application/testing/index.js';
import { FileAttachmentStore } from '../../infrastructure/attachments/file-attachment-store.js';
import { SseHub } from '../../infrastructure/sse/sse-hub.js';
import { asOwner } from './as-owner.js';
import { buildServer } from './server.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = Buffer.from('%PDF-1.4\n%%EOF');

let root: string;
let app: TestApp;
let http: FastifyInstance;
let bare: FastifyInstance;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'att-http-'));
  app = buildTestApp({ attachmentStore: new FileAttachmentStore(root) });
  bare = buildServer(app, { stream: new SseHub() });
  http = asOwner(buildServer(app, { stream: new SseHub() }));
});
afterEach(async () => {
  await Promise.all([bare.close(), http.close()]);
  await rm(root, { recursive: true, force: true });
});

const upload = (body: Buffer, type: string, name = 'shot.png') =>
  http.inject({
    method: 'POST',
    url: `/api/attachments?name=${encodeURIComponent(name)}`,
    headers: { 'content-type': type },
    payload: body,
  });

describe('POST /api/attachments', () => {
  it('stores an image and answers its description (ATT-08)', async () => {
    const res = await upload(PNG, 'image/png');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      name: 'shot.png',
      contentType: 'image/png',
      sizeBytes: PNG.length,
    });
    expect(res.json().id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('refuses a request without the owner header (ATT-13)', async () => {
    const res = await bare.inject({
      method: 'POST',
      url: '/api/attachments',
      headers: { 'content-type': 'image/png' },
      payload: PNG,
    });
    expect(res.statusCode).toBe(403);
  });

  it('refuses SVG, an unknown type and a body that is not its declared type', async () => {
    expect((await upload(Buffer.from('<svg/>'), 'image/svg+xml')).statusCode).toBe(415);
    expect((await upload(Buffer.from('hello'), 'text/plain')).statusCode).toBe(400);
    expect((await upload(Buffer.from('hello'), 'application/zip')).statusCode).toBe(415);
    expect((await upload(Buffer.from('<svg onload=1/>'), 'image/png')).statusCode).toBe(400);
    expect((await upload(PNG, 'image/jpeg')).statusCode).toBe(400);
  });

  it('refuses a file over the configured size from its announced length (ATT-03)', async () => {
    await app.config.update({ attachments: { maxFileMb: 1 } });
    const res = await upload(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]), 'image/png');
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/over 1 MB/);
  });
});

describe('sending and reading back', () => {
  it('claims the uploads with the message and serves them for their thread only (ATT-10, ATT-13)', async () => {
    const image = (await upload(PNG, 'image/png')).json();
    const pdf = (await upload(PDF, 'application/pdf', 'spec.pdf')).json();

    const posted = await http.inject({
      method: 'POST',
      url: '/api/threads',
      payload: { text: '', attachmentIds: [image.id, pdf.id] },
    });
    expect(posted.statusCode).toBe(201);
    const thread = posted.json();
    expect(thread.title).toBe('Attachment');
    expect(thread.messages[0].body.attachments).toEqual([image, pdf]);

    const shot = await http.inject({ url: `/api/threads/${thread.id}/attachments/${image.id}` });
    expect(shot.statusCode).toBe(200);
    expect(shot.headers['content-type']).toBe('image/png');
    expect(shot.headers['x-content-type-options']).toBe('nosniff');
    expect(shot.headers['content-disposition']).toBeUndefined();
    expect(shot.rawPayload.equals(PNG)).toBe(true);

    const doc = await http.inject({ url: `/api/threads/${thread.id}/attachments/${pdf.id}` });
    expect(doc.headers['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''spec\.pdf$/);

    const other = await app.seed.thread();
    const foreign = await http.inject({ url: `/api/threads/${other.id}/attachments/${image.id}` });
    expect(foreign.statusCode).toBe(404);
    expect(
      (await http.inject({ url: `/api/threads/${thread.id}/attachments/${'0'.repeat(32)}` }))
        .statusCode,
    ).toBe(404);
    expect(
      (await http.inject({ url: `/api/threads/${thread.id}/attachments/..%2Fx` })).statusCode,
    ).toBe(404);
  });

  it('refuses the whole message for an unknown or used upload and stores nothing (ATT-10)', async () => {
    const image = (await upload(PNG, 'image/png')).json();
    const first = await http.inject({
      method: 'POST',
      url: '/api/threads',
      payload: { text: 'one', attachmentIds: [image.id] },
    });
    expect(first.statusCode).toBe(201);
    const threadsBefore = app.db.tables.threads.size;

    const again = await http.inject({
      method: 'POST',
      url: '/api/threads',
      payload: { text: 'two', attachmentIds: [image.id] },
    });
    expect(again.statusCode).toBe(400);
    expect(app.db.tables.threads.size).toBe(threadsBefore);
  });

  it('refuses more files than the limit and an empty message (ATT-03)', async () => {
    await app.config.update({ attachments: { maxPerMessage: 1 } });
    const a = (await upload(PNG, 'image/png')).json();
    const b = (await upload(PNG, 'image/png')).json();
    const many = await http.inject({
      method: 'POST',
      url: '/api/threads',
      payload: { text: 'x', attachmentIds: [a.id, b.id] },
    });
    expect(many.statusCode).toBe(400);
    const empty = await http.inject({ method: 'POST', url: '/api/threads', payload: {} });
    expect(empty.statusCode).toBe(400);
  });
});
