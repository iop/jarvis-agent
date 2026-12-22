import type { TaskStage } from '@jarvis/shared';
import { normaliseCommands, type TaskEvent } from '../../domain/index.js';
import type { AwaitPermission } from '../permissions/await-permission.js';
import type { RequestPermission } from '../permissions/request-permission.js';
import type { RunIdentity } from '../run-identity.js';
import { transact } from '../transaction.js';
import { CHECKS_UPDATE_TOOL } from './checks-refresh.js';
import type { TaskDeps } from './deps.js';
import { loadWorkerTask } from './guards.js';

export interface ProposeChecksInput {
  readonly commands: readonly string[];
  readonly reason: string;
}

export type ProposeChecksResult =
  | { readonly ok: true; readonly commands: readonly string[] }
  | {
      readonly ok: false;
      readonly reason:
        'wrong_stage' | 'no_checks_declared' | 'empty' | 'unchanged' | 'declined' | 'stale';
      readonly detail: string;
    };

/**
 * Stages after spec approval in which the worker may still call `open_pr`. `Verifying` is where a command
 * that could not start leaves the task, which is exactly when the list needs correcting.
 */
const ALLOWED_STAGES: readonly TaskStage[] = ['Implementing', 'Verifying', 'Reviewing', 'Fixing'];

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function approvedList(journal: readonly TaskEvent[]): string[] | null {
  for (let i = journal.length - 1; i >= 0; i -= 1) {
    const event = journal[i];
    if (event?.type === 'checks_fixed') {
      const commands = strings(event.data['commands']);
      return commands.length > 0 ? commands : null;
    }
  }
  return null;
}

/**
 * ADR-0022, amendment 2026-12-02: the worker found that the approved check list cannot run as it is
 * (a command in the wrong directory, a script that does not exist) and proposes a corrected one. The
 * owner gets the same permission card a refresh from main raises, with the old list, the new one and
 * the worker's reason; this waits for the answer. Nothing new runs before the owner allows it:
 * `settleChecksRequest` freezes the list inside the answering transaction.
 */
export class ProposeChecks {
  constructor(
    private readonly deps: TaskDeps & {
      readonly permissions: {
        readonly request: RequestPermission;
        readonly await: AwaitPermission;
      };
    },
  ) {}

  async execute(identity: RunIdentity, input: ProposeChecksInput): Promise<ProposeChecksResult> {
    const { task, journal } = await transact(this.deps, async (tx) => {
      const found = await loadWorkerTask(tx, identity);
      return { task: found, journal: await tx.journal.list(found.id) };
    });
    if (!ALLOWED_STAGES.includes(task.stage)) {
      return {
        ok: false,
        reason: 'wrong_stage',
        detail: `${task.id} is ${task.stage}. Before the spec is approved, pass the list as checkCommands to submit_spec_for_approval; propose_checks works in ${ALLOWED_STAGES.join(', ')}.`,
      };
    }
    const previous = approvedList(journal);
    if (previous === null) {
      return {
        ok: false,
        reason: 'no_checks_declared',
        detail: 'No list was approved for this task; ask_owner which commands to run.',
      };
    }
    const proposed = normaliseCommands(input.commands);
    if (proposed.length === 0) {
      return {
        ok: false,
        reason: 'empty',
        detail: 'The new list has no command; pass the whole list.',
      };
    }
    if (proposed.join('\n') === previous.join('\n')) {
      return { ok: false, reason: 'unchanged', detail: 'This is the approved list already.' };
    }

    const added = proposed.filter((command) => !previous.includes(command));
    const removed = previous.filter((command) => !proposed.includes(command));
    const permissionId = await this.deps.permissions.request.execute(identity, {
      tool_name: CHECKS_UPDATE_TOOL,
      description: `The worker of ${task.id} asks to change the check commands Jarvis runs before opening the PR. They run on your machine as your user. Approve to use the new list, deny to keep the current one. Reason: ${input.reason.trim()}`,
      input: { origin: 'worker', reason: input.reason.trim(), previous, proposed, added, removed },
    });
    const answer = await this.deps.permissions.await.execute(permissionId);
    if (answer.behavior !== 'allow') {
      return {
        ok: false,
        reason: 'declined',
        detail: `The owner did not approve the new list (${answer.message}); the approved list stays.`,
      };
    }

    const now = await transact(this.deps, (tx) => tx.journal.list(task.id));
    const frozen = approvedList(now);
    if (frozen === null || frozen.join('\n') !== proposed.join('\n')) {
      return {
        ok: false,
        reason: 'stale',
        detail:
          'The approved list changed while the owner was deciding; nothing was replaced. Read it again before proposing.',
      };
    }
    return { ok: true, commands: frozen };
  }
}
