import type { AttachmentDto } from '@jarvis/shared';

/** A stored file as a run or the web app reads it. */
export interface AttachmentFile {
  /** Absolute path on the server's disk. */
  readonly path: string;
  readonly name: string;
  readonly contentType: AttachmentDto['contentType'];
  readonly sizeBytes: number;
}

/**
 * ADR-0032: files the owner sends in the chat. An upload waits in `pending` until a message claims it;
 * a claimed file lives in its thread's directory until the task ends (ATT-21, ATT-22). The engine picks
 * the stored name and the type; the client's name is only a label.
 */
export interface AttachmentStore {
  /** Decide the type from the first bytes, store the file in `pending`. Refuses a wrong or unknown type. */
  stage(input: {
    readonly bytes: Uint8Array;
    /** The request's `Content-Type`; a different detected type is refused (ATT-08). */
    readonly declaredType: string | null;
    readonly name: string;
  }): Promise<AttachmentDto>;
  /** Copy the named uploads into the thread's directory. Refuses an id that is not pending (ATT-10). */
  claim(ids: readonly string[], threadId: string): Promise<readonly AttachmentDto[]>;
  /** After the message committed: drop the `pending` copies. */
  releasePending(ids: readonly string[]): Promise<void>;
  /** The message did not commit: drop the copies made in the thread's directory. */
  unclaim(threadId: string, ids: readonly string[]): Promise<void>;
  /** A claimed file of the thread, or null when it is gone. */
  open(threadId: string, id: string): Promise<AttachmentFile | null>;
  /** Where a claimed file is, for the text a run reads. Does not check that it exists. */
  pathOf(threadId: string, attachment: Pick<AttachmentDto, 'id' | 'contentType'>): string;
  /** Delete some claimed files of a thread; a missing file is fine. */
  removeFiles(threadId: string, ids: readonly string[]): Promise<void>;
  /** Delete the thread's whole directory. */
  removeThread(threadId: string): Promise<void>;
  /** Threads that have a directory, for the sweep. */
  threadIds(): Promise<readonly string[]>;
  /** Ids of the claimed files of a thread. */
  listThread(threadId: string): Promise<readonly string[]>;
  /** Delete uploads in `pending` older than `maxAgeMs`; returns how many. */
  sweepPending(maxAgeMs: number): Promise<number>;
}
