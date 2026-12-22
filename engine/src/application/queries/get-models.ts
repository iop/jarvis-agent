import { TASK_MODELS, modelFamily, modelLabel, type ModelsDto } from '@jarvis/shared';
import type { UnitOfWork } from '../ports/unit-of-work.js';

/** How many recent model ids to look through; a handful of families is all there ever is. */
const RECENT_IDS = 50;

/**
 * `GET /api/models`: each `claude --model` alias with the model id the CLI last resolved it to and a
 * label such as `Opus 5.5`. The ids are the ones runs already recorded (`model_usage`, the same keys
 * the usage report groups by), so no version is written down here and nothing goes stale. An alias
 * that has never run is labelled with its own name.
 */
export class GetModels {
  constructor(private readonly deps: { readonly uow: UnitOfWork }) {}

  async execute(): Promise<ModelsDto> {
    const ids = await this.deps.uow.run((tx) => tx.runs.recentModelIds(RECENT_IDS));
    return TASK_MODELS.map((alias) => {
      const resolvedId = ids.find((id) => modelFamily(id) === alias) ?? null;
      return { alias, resolvedId, label: modelLabel(alias, resolvedId) };
    });
  }
}
