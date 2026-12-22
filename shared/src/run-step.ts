import { z } from 'zod';
import { IsoDateSchema } from './common.js';
import type { RunEvent } from './run-event.js';

/** Tools whose calls are shown as run steps. `Task` is what older CLI versions call `Agent`. */
export const RUN_STEP_TOOLS = ['Agent', 'Task', 'Skill'] as const;

export const RunStepKindSchema = z.enum(['subagent', 'skill']);
export type RunStepKind = z.infer<typeof RunStepKindSchema>;

/** `interrupted`: the run ended before the call returned. */
export const RunStepStatusSchema = z.enum(['running', 'done', 'failed', 'interrupted']);
export type RunStepStatus = z.infer<typeof RunStepStatusSchema>;

const StepSchema = z.object({
  toolUseId: z.string().min(1),
  kind: RunStepKindSchema,
  /** The subagent type or the skill name. */
  name: z.string().min(1),
  description: z.string().optional(),
  startedAt: IsoDateSchema,
  endedAt: IsoDateSchema.optional(),
  status: RunStepStatusSchema,
  /**
   * What the subagent reported it used, from the `<usage>` block the CLI appends to its result:
   * every token of its own session (input, output and cache together), and its tool calls.
   * Absent for a skill, a call still running, or an older CLI that did not report it.
   */
  tokens: z.number().int().min(0).optional(),
  toolUses: z.number().int().min(0).optional(),
});
export type ChildRunStep = z.infer<typeof StepSchema>;

/** A subagent or a skill a run used; `children` are the steps made inside a subagent. */
export const RunStepSchema = StepSchema.extend({ children: z.array(StepSchema) });
export type RunStep = z.infer<typeof RunStepSchema>;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** Tokens and tool calls from a subagent result's `<usage>` block (`subagent_tokens` or the older `total_tokens`). */
export function parseSubagentUsage(content: string): { tokens?: number; toolUses?: number } {
  const block = /<usage>([\s\S]*?)<\/usage>/.exec(content)?.[1];
  if (block === undefined) return {};
  const tokens = /(?:subagent_tokens|total_tokens):\s*(\d+)/.exec(block)?.[1];
  const toolUses = /tool_uses:\s*(\d+)/.exec(block)?.[1];
  return {
    ...(tokens === undefined ? {} : { tokens: Number(tokens) }),
    ...(toolUses === undefined ? {} : { toolUses: Number(toolUses) }),
  };
}

type ToolUse = Extract<RunEvent, { kind: 'tool_use' }>;
type ToolResult = Extract<RunEvent, { kind: 'tool_result' }>;

function stepOf(use: ToolUse, result: ToolResult | undefined, runFinished: boolean): ChildRunStep {
  const { toolUseId, name: tool, input } = use.payload;
  const skill = tool === 'Skill';
  const description = skill ? undefined : text(input['description']);
  const unanswered = runFinished ? 'interrupted' : 'running';
  return {
    toolUseId,
    kind: skill ? 'skill' : 'subagent',
    // The CLI runs `general-purpose` when a call names no subagent type.
    name: skill
      ? (text(input['skill']) ?? 'unknown')
      : (text(input['subagent_type']) ?? 'general-purpose'),
    ...(description === undefined ? {} : { description }),
    startedAt: use.at,
    ...(result === undefined ? {} : { endedAt: result.at }),
    status: result === undefined ? unanswered : result.payload.isError ? 'failed' : 'done',
    ...(result === undefined || skill ? {} : parseSubagentUsage(result.payload.content)),
  };
}

/**
 * The subagents and skills of one run, in call order. `events` are the run's events in `seq` order;
 * other events are ignored. A call made inside a subagent nests under the outermost step above it;
 * one whose parent is not among the events stays at the top level.
 */
export function deriveRunSteps(events: readonly RunEvent[], runFinished: boolean): RunStep[] {
  const results = new Map<string, ToolResult>();
  for (const event of events) {
    if (event.kind === 'tool_result') results.set(event.payload.toolUseId, event);
  }
  const tools: readonly string[] = RUN_STEP_TOOLS;
  /** Every step seen so far, mapped to the top-level step it is shown under (itself if top-level). */
  const roots = new Map<string, RunStep>();
  const top: RunStep[] = [];
  for (const event of events) {
    if (event.kind !== 'tool_use' || !tools.includes(event.payload.name)) continue;
    const step = stepOf(event, results.get(event.payload.toolUseId), runFinished);
    const parent =
      event.parentToolUseId === undefined ? undefined : roots.get(event.parentToolUseId);
    if (parent === undefined) {
      const root: RunStep = { ...step, children: [] };
      top.push(root);
      roots.set(step.toolUseId, root);
    } else {
      parent.children.push(step);
      roots.set(step.toolUseId, parent);
    }
  }
  return top;
}
