import { mkdtemp, readdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvalidInputError } from '../../application/errors.js';
import { FileAttachmentStore } from './file-attachment-store.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF');
const SVG = new TextEncoder().encode('<svg onload="alert(1)"/>');

let root: string;
let store: FileAttachmentStore;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'att-'));
  store = new FileAttachmentStore(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('FileAttachmentStore', () => {
  it('decides the type from the first bytes and refuses the rest (ATT-08)', async () => {
    expect(
      (await store.stage({ bytes: PNG, declaredType: 'image/png', name: 'a.png' })).contentType,
    ).toBe('image/png');
    expect((await store.stage({ bytes: PDF, declaredType: null, name: 'a.pdf' })).contentType).toBe(
      'application/pdf',
    );
    await expect(
      store.stage({ bytes: SVG, declaredType: 'image/svg+xml', name: 'x.svg' }),
    ).rejects.toBeInstanceOf(InvalidInputError);
    await expect(
      store.stage({ bytes: PNG, declaredType: 'image/jpeg', name: 'x.jpg' }),
    ).rejects.toBeInstanceOf(InvalidInputError);
  });

  it('generates the stored name and never uses the label as a path (ATT-09)', async () => {
    const dto = await store.stage({
      bytes: PNG,
      declaredType: 'image/png',
      name: '../../etc/passwd\n' + 'x'.repeat(300),
    });
    expect(dto.id).toMatch(/^[0-9a-f]{32}$/);
    expect(dto.name.length).toBeLessThanOrEqual(200);
    expect(dto.name).not.toContain('\n');
    expect(await readdir(join(root, 'pending'))).toContain(`${dto.id}.png`);
  });

  it('claims into the thread directory and releases pending after commit (ATT-10)', async () => {
    const dto = await store.stage({ bytes: PNG, declaredType: 'image/png', name: 'shot.png' });
    const [claimed] = await store.claim([dto.id], 'th-1');
    expect(claimed).toEqual(dto);
    expect(store.pathOf('th-1', dto)).toBe(join(root, 'th-1', `${dto.id}.png`));
    expect((await store.open('th-1', dto.id))?.name).toBe('shot.png');
    expect(await store.open('th-2', dto.id)).toBeNull();
    await store.releasePending([dto.id]);
    await expect(store.claim([dto.id], 'th-1')).rejects.toBeInstanceOf(InvalidInputError);
    expect(await store.listThread('th-1')).toEqual([dto.id]);
  });

  it('leaves the upload usable when the claim fails or is rolled back', async () => {
    const one = await store.stage({ bytes: PNG, declaredType: null, name: 'one.png' });
    await expect(store.claim([one.id, 'f'.repeat(32)], 'th-1')).rejects.toBeInstanceOf(
      InvalidInputError,
    );
    await expect(store.claim(['../x'], 'th-1')).rejects.toBeInstanceOf(InvalidInputError);
    expect(await store.listThread('th-1')).toEqual([]);
    await store.claim([one.id], 'th-1');
    await store.unclaim('th-1', [one.id]);
    expect(await store.open('th-1', one.id)).toBeNull();
    await expect(store.claim([one.id], 'th-1')).resolves.toHaveLength(1);
  });

  it('removes some files, or the whole thread', async () => {
    const a = await store.stage({ bytes: PNG, declaredType: null, name: 'a' });
    const b = await store.stage({ bytes: PDF, declaredType: null, name: 'b' });
    await store.claim([a.id, b.id], 'th-1');
    expect(await store.threadIds()).toEqual(['th-1']);
    await store.removeFiles('th-1', [a.id]);
    expect(await store.listThread('th-1')).toEqual([b.id]);
    await store.removeThread('th-1');
    expect(await store.threadIds()).toEqual([]);
    await expect(store.removeThread('th-9')).resolves.toBeUndefined();
  });

  it('sweeps only old uploads from pending (ATT-11)', async () => {
    const old = await store.stage({ bytes: PNG, declaredType: null, name: 'old' });
    const fresh = await store.stage({ bytes: PNG, declaredType: null, name: 'fresh' });
    const past = new Date(Date.now() - 48 * 3600_000);
    for (const ext of ['png', 'json'])
      await utimes(join(root, 'pending', `${old.id}.${ext}`), past, past);
    expect(await store.sweepPending(24 * 3600_000)).toBe(1);
    await expect(stat(join(root, 'pending', `${fresh.id}.png`))).resolves.toBeTruthy();
    await expect(store.claim([old.id], 'th-1')).rejects.toBeInstanceOf(InvalidInputError);
  });
});
