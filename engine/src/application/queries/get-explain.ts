import { NotFoundError } from '../errors.js';
import type { ArtifactStore, ExplainPage } from '../ports/artifact-store.js';
import type { UnitOfWork } from '../ports/unit-of-work.js';

/** `GET /api/tasks/:id/explain` (ADR-0033): the page the worker drew for the task's spec and plan. */
export class GetExplain {
  constructor(
    private readonly deps: { readonly uow: UnitOfWork; readonly artifacts: ArtifactStore },
  ) {}

  async execute(taskId: string): Promise<ExplainPage> {
    const task = await this.deps.uow.run((tx) => tx.tasks.get(taskId));
    if (task === null) throw new NotFoundError('task', taskId);
    const page = await this.deps.artifacts.readExplain(taskId);
    if (page === null) throw new NotFoundError('explain page', taskId);
    return page;
  }
}
