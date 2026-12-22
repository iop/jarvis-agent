import { ciState, latestByName, type CiState } from '../../domain/index.js';
import { untrustedContent } from '../conversation/untrusted.js';
import type { CodeHost } from '../ports/code-host.js';
import type { UnitOfWork } from '../ports/unit-of-work.js';
import type { RunIdentity } from '../run-identity.js';
import { loadWorkerTask } from '../tasks/guards.js';

export type PrStatusResult =
  | {
      readonly ok: true;
      readonly prNumber: number;
      readonly state: 'open' | 'closed' | 'merged';
      readonly headSha: string;
      readonly ci: CiState;
      /** One line per check, wrapped: check names come from the repository's CI. */
      readonly checks: string;
    }
  | { readonly ok: false; readonly reason: 'no_pr' | 'unavailable'; readonly detail: string };

/**
 * What GitHub says about the task's own pull request right now. A worker has no GitHub token
 * (ADR-0022), so without this it could only trust the message that started its run.
 */
export class GetPrStatus {
  constructor(private readonly deps: { readonly uow: UnitOfWork; readonly codeHost: CodeHost }) {}

  async execute(identity: RunIdentity): Promise<PrStatusResult> {
    const task = await this.deps.uow.run((tx) => loadWorkerTask(tx, identity));
    if (task.pr === null) {
      return { ok: false, reason: 'no_pr', detail: `${task.id} has no pull request yet.` };
    }
    try {
      const now = await this.deps.codeHost.snapshot(task.pr.number, task.targetRepo ?? undefined);
      const lines = latestByName(now.checks).map((c) =>
        `- ${c.name}: ${c.status === 'completed' ? c.conclusion : c.status} ${c.url ?? ''}`.trimEnd(),
      );
      return {
        ok: true,
        prNumber: task.pr.number,
        state: now.state ?? 'open',
        headSha: now.headSha,
        ci: ciState(now),
        checks: untrustedContent({ source: 'ci-checks', body: lines.join('\n') }),
      };
    } catch (error) {
      return {
        ok: false,
        reason: 'unavailable',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
