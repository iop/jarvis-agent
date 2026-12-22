import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AttachmentIdSchema, type AttachmentDto } from '@jarvis/shared';
import { InvalidInputError } from '../../application/errors.js';
import type { AttachmentFile, AttachmentStore } from '../../application/ports/attachment-store.js';
import { detectType, EXTENSION, typeOfExtension } from './sniff.js';

const NAME_LENGTH = 200;

/** A thread id becomes a directory name: nothing that could leave the root. */
function segment(id: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`Invalid path segment: ${JSON.stringify(id)}`);
  return id;
}

function label(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return (clean === '' ? 'file' : clean).slice(0, NAME_LENGTH);
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

/**
 * ADR-0032: `<root>/pending/<id>.<ext>` after upload, `<root>/<threadId>/<id>.<ext>` once a message
 * claims it. Each file has a `<id>.json` next to it with the owner's label.
 */
export class FileAttachmentStore implements AttachmentStore {
  constructor(private readonly root: string) {}

  private pendingDir(): string {
    return join(this.root, 'pending');
  }

  private threadDir(threadId: string): string {
    return join(this.root, segment(threadId));
  }

  async stage(input: {
    bytes: Uint8Array;
    declaredType: string | null;
    name: string;
  }): Promise<AttachmentDto> {
    const detected = detectType(input.bytes);
    if (detected === null) {
      throw new InvalidInputError('Unsupported file: send a PNG, JPEG, WebP, GIF or PDF');
    }
    const declared = input.declaredType?.split(';')[0]?.trim().toLowerCase() ?? null;
    if (declared !== null && declared !== detected) {
      throw new InvalidInputError(`The file is ${detected}, not ${declared}`);
    }
    const id = randomBytes(16).toString('hex');
    const dto: AttachmentDto = {
      id,
      name: label(input.name),
      contentType: detected,
      sizeBytes: input.bytes.length,
    };
    const dir = this.pendingDir();
    await mkdir(dir, { recursive: true });
    await this.writeAtomic(join(dir, `${id}.${EXTENSION[detected]}`), input.bytes);
    await this.writeAtomic(join(dir, `${id}.json`), JSON.stringify({ name: dto.name }));
    return dto;
  }

  private async writeAtomic(path: string, data: Uint8Array | string): Promise<void> {
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(temp, data);
    await rename(temp, path);
  }

  /** The file with this id in `dir`, whatever its extension, or null. */
  private async find(dir: string, id: string): Promise<AttachmentFile | null> {
    AttachmentIdSchema.parse(id);
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch (error) {
      if (missing(error)) return null;
      throw error;
    }
    for (const entry of entries) {
      const [stem, extension, extra] = entry.split('.');
      if (stem !== id || extension === undefined || extra !== undefined) continue;
      const contentType = typeOfExtension(extension);
      if (contentType === null) continue;
      const path = join(dir, entry);
      const info = await stat(path);
      let name = id;
      try {
        name = (JSON.parse(await readFile(join(dir, `${id}.json`), 'utf8')) as { name: string })
          .name;
      } catch {
        // A missing label is only a missing label.
      }
      return { path, name, contentType, sizeBytes: info.size };
    }
    return null;
  }

  async claim(ids: readonly string[], threadId: string): Promise<readonly AttachmentDto[]> {
    const target = this.threadDir(threadId);
    const claimed: AttachmentDto[] = [];
    try {
      for (const id of ids) {
        const file = AttachmentIdSchema.safeParse(id).success
          ? await this.find(this.pendingDir(), id)
          : null;
        if (file === null) {
          throw new InvalidInputError(`Attachment ${id} does not exist or was already sent`);
        }
        await mkdir(target, { recursive: true });
        const extension = EXTENSION[file.contentType];
        await copyFile(file.path, join(target, `${id}.${extension}`));
        await this.writeAtomic(join(target, `${id}.json`), JSON.stringify({ name: file.name }));
        claimed.push({
          id,
          name: file.name,
          contentType: file.contentType,
          sizeBytes: file.sizeBytes,
        });
      }
    } catch (error) {
      await this.removeFiles(
        threadId,
        claimed.map((c) => c.id),
      );
      throw error;
    }
    return claimed;
  }

  async releasePending(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      const file = await this.find(this.pendingDir(), id);
      if (file !== null) await rm(file.path, { force: true });
      await rm(join(this.pendingDir(), `${id}.json`), { force: true });
    }
  }

  unclaim(threadId: string, ids: readonly string[]): Promise<void> {
    return this.removeFiles(threadId, ids);
  }

  async open(threadId: string, id: string): Promise<AttachmentFile | null> {
    if (!AttachmentIdSchema.safeParse(id).success) return null;
    return this.find(this.threadDir(threadId), id);
  }

  pathOf(threadId: string, attachment: Pick<AttachmentDto, 'id' | 'contentType'>): string {
    AttachmentIdSchema.parse(attachment.id);
    return join(this.threadDir(threadId), `${attachment.id}.${EXTENSION[attachment.contentType]}`);
  }

  async removeFiles(threadId: string, ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      const file = await this.find(this.threadDir(threadId), id);
      if (file !== null) await rm(file.path, { force: true });
      await rm(join(this.threadDir(threadId), `${id}.json`), { force: true });
    }
  }

  async removeThread(threadId: string): Promise<void> {
    await rm(this.threadDir(threadId), { recursive: true, force: true });
  }

  async threadIds(): Promise<readonly string[]> {
    try {
      const entries = await readdir(this.root, { withFileTypes: true });
      return entries.filter((e) => e.isDirectory() && e.name !== 'pending').map((e) => e.name);
    } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }

  async listThread(threadId: string): Promise<readonly string[]> {
    try {
      const entries = await readdir(this.threadDir(threadId));
      return entries
        .filter((name) => !name.endsWith('.json') && !name.endsWith('.tmp'))
        .map((name) => name.split('.')[0] ?? '')
        .filter((id) => AttachmentIdSchema.safeParse(id).success);
    } catch (error) {
      if (missing(error)) return [];
      throw error;
    }
  }

  async sweepPending(maxAgeMs: number): Promise<number> {
    let entries: string[];
    try {
      entries = await readdir(this.pendingDir());
    } catch (error) {
      if (missing(error)) return 0;
      throw error;
    }
    let removed = 0;
    for (const entry of entries) {
      const path = join(this.pendingDir(), entry);
      try {
        const info = await stat(path);
        if (Date.now() - info.mtimeMs > maxAgeMs) {
          await rm(path, { force: true });
          if (!entry.endsWith('.json')) removed += 1;
        }
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    return removed;
  }
}
