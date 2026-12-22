import { z } from 'zod';
import { TaskModelSchema } from '../enums.js';

/**
 * `GET /api/models`: the `claude --model` aliases the owner can pick, each with the model id the CLI
 * last resolved it to (read from what runs recorded) and a label for the UI. `resolvedId` is null for
 * an alias that has never run; its label is then the capitalised alias.
 */
export const ModelInfoSchema = z.strictObject({
  alias: TaskModelSchema,
  resolvedId: z.string().nullable(),
  label: z.string().min(1),
});
export type ModelInfo = z.infer<typeof ModelInfoSchema>;
export const ModelsDtoSchema = z.array(ModelInfoSchema);
export type ModelsDto = z.infer<typeof ModelsDtoSchema>;

const DATE_STAMP = /^\d{8}$/;
const VERSION_PART = /^\d{1,2}$/;
const FAMILY = /^[a-z]+$/;

const capitalise = (text: string): string => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;

/** Splits a model id like `claude-opus-5-5` or `claude-haiku-4-5-20251001[1m]` into lowercase parts. */
function partsOf(modelId: string): string[] {
  const bare = modelId
    .trim()
    .toLowerCase()
    .replace(/\[.*\]$/, '');
  return bare.split('-').filter((part) => part !== '' && part !== 'claude' && part !== 'latest');
}

/** The family word of a model id (`opus` for `claude-opus-5-5`), or null when there is none. */
export function modelFamily(modelId: string): string | null {
  return partsOf(modelId).find((part) => FAMILY.test(part)) ?? null;
}

/**
 * `claude-opus-5-5` becomes `Opus 5.5`; a trailing date stamp is dropped (`claude-haiku-4-5-20251001`
 * is `Haiku 4.5`) and so is the old order (`claude-3-5-sonnet-20241022` is `Sonnet 3.5`). Null when the
 * id has no family word.
 */
export function formatModelId(modelId: string): string | null {
  const parts = partsOf(modelId);
  const family = parts.find((part) => FAMILY.test(part));
  if (family === undefined) return null;
  const version = parts.filter((part) => !DATE_STAMP.test(part) && VERSION_PART.test(part));
  return version.length === 0 ? capitalise(family) : `${capitalise(family)} ${version.join('.')}`;
}

/** The label of an alias: its resolved version when known, else the capitalised alias. */
export function modelLabel(alias: string, resolvedId: string | null): string {
  return (resolvedId === null ? null : formatModelId(resolvedId)) ?? capitalise(alias);
}
