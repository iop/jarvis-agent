export interface Worktree {
  readonly branch: string;
  readonly path: string;
}

export interface WorktreeManager {
  /**
   * Idempotent: a second call for the same task returns the existing worktree. Never deletes anything.
   * `targetRepo` (ADR-0012) creates the worktree against that repo (cloned on demand) instead of the
   * configured default; null/absent keeps today's behaviour.
   */
  create(taskId: string, targetRepo?: { owner: string; name: string } | null): Promise<Worktree>;
  /**
   * ADR-0018: a worktree standing on an existing pull request's head, for a `ui_check` task. The
   * local branch is `jarvis-check/<taskId>` — a different prefix from `jarvis/*`, so no push rule
   * written for task branches can ever match a branch holding someone else's commits. Idempotent.
   */
  createForPullRequest(
    taskId: string,
    targetRepo: { owner: string; name: string } | null,
    prNumber: number,
  ): Promise<Worktree>;
  /**
   * docs/specs/research-tasks.md: where a `research` worker stands. With a repo, a detached worktree
   * on the repo's base branch — no branch is created, so nothing under `jarvis/` exists and nothing
   * the worker could commit has a name to be pushed under. Without one, an empty directory that is
   * no repository at all. `branch` is the base branch name, or `''` without a repo. Idempotent.
   */
  createForResearch(
    taskId: string,
    targetRepo: { owner: string; name: string } | null,
  ): Promise<Worktree>;
  /**
   * ADR-0021: does `relativePath` name a file inside the worktree at `worktreePath`? A path that
   * climbs out of the worktree is never a file of it.
   */
  hasFile(worktreePath: string, relativePath: string): Promise<boolean>;
}
