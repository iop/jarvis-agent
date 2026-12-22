export type NoticeKind = 'approval' | 'question' | 'permission' | 'stopped' | 'review' | 'failed';

export interface OwnerNotice {
  readonly taskId: string;
  readonly kind: NoticeKind;
  /** The owner has been told about this wait before. */
  readonly reminder: boolean;
}

/**
 * A push to the owner's phone and desktop (ADR-0035). It goes through somebody else's server, so a notice
 * says which task waits and for what, never a title, a question or a repository. Rejects when it was not
 * accepted; the caller tries again later.
 */
export interface OwnerNotifier {
  notify(notice: OwnerNotice): Promise<void>;
}
