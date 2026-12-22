import type { RunStatsRefusal } from '@jarvis/shared';
import type { Task } from '../../domain/index.js';
import { ForbiddenError } from '../errors.js';
import type { Repositories } from '../ports/unit-of-work.js';
import type { RunIdentity } from '../run-identity.js';

/**
 * ADR-0034: the run statistics are for a worker of a `research` task only. Another worker gets a
 * refusal it can read; a non-worker never reaches here (the role check of the agent route).
 */
export async function researchCaller(
  tx: Repositories,
  identity: RunIdentity,
): Promise<{ ok: true; task: Task } | RunStatsRefusal> {
  if (identity.role !== 'worker' || identity.taskId === undefined) {
    throw new ForbiddenError('this tool is only available to a worker run of a task');
  }
  const task = await tx.tasks.get(identity.taskId);
  if (task?.kind !== 'research') {
    return {
      ok: false,
      reason: 'wrong_kind',
      detail: 'Run statistics are only available to research tasks.',
    };
  }
  return { ok: true, task };
}
