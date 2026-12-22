import { describe, expect, it } from 'vitest';
import type { RunEvent } from './run-event.js';
import { RunStepSchema, deriveRunSteps, parseSubagentUsage } from './run-step.js';

const at = (second: number) => `2026-10-26T10:00:${String(second).padStart(2, '0')}.000Z`;

const use = (
  seq: number,
  toolUseId: string,
  name: string,
  input: Record<string, unknown>,
  parentToolUseId?: string,
): RunEvent => ({
  seq,
  runId: 'run-1',
  at: at(seq),
  ...(parentToolUseId === undefined ? {} : { parentToolUseId }),
  kind: 'tool_use',
  payload: { toolUseId, name, input },
});

const result = (seq: number, toolUseId: string, isError = false): RunEvent => ({
  seq,
  runId: 'run-1',
  at: at(seq),
  kind: 'tool_result',
  payload: { toolUseId, content: '', isError },
});

describe('deriveRunSteps', () => {
  it('pairs subagent and skill calls with their results and ignores other events', () => {
    const steps = deriveRunSteps(
      [
        use(0, 's1', 'Skill', { skill: 'sdd-flow' }),
        result(1, 's1'),
        use(2, 'b1', 'Bash', { command: 'ls' }),
        result(3, 'b1'),
        use(4, 'a1', 'Agent', { subagent_type: 'reviewer', description: 'Review the diff' }),
        result(5, 'a1', true),
      ],
      true,
    );
    expect(steps).toEqual([
      {
        toolUseId: 's1',
        kind: 'skill',
        name: 'sdd-flow',
        startedAt: at(0),
        endedAt: at(1),
        status: 'done',
        children: [],
      },
      {
        toolUseId: 'a1',
        kind: 'subagent',
        name: 'reviewer',
        description: 'Review the diff',
        startedAt: at(4),
        endedAt: at(5),
        status: 'failed',
        children: [],
      },
    ]);
    expect(steps.map((step) => RunStepSchema.parse(step))).toEqual(steps);
  });

  it('accepts the older `Task` name and defaults the subagent type', () => {
    expect(deriveRunSteps([use(0, 'a1', 'Task', {})], false)).toMatchObject([
      { kind: 'subagent', name: 'general-purpose' },
    ]);
  });

  it('marks a call without a result running while the run lives, interrupted once it ended', () => {
    const events = [use(0, 'a1', 'Agent', { subagent_type: 'implementer' })];
    expect(deriveRunSteps(events, false)[0]?.status).toBe('running');
    expect(deriveRunSteps(events, true)[0]?.status).toBe('interrupted');
    expect(deriveRunSteps(events, true)[0]).not.toHaveProperty('endedAt');
  });

  it('nests what a subagent loaded under it, also across parallel lanes', () => {
    const steps = deriveRunSteps(
      [
        use(0, 'a1', 'Agent', { subagent_type: 'implementer', description: 'Lane A' }),
        use(1, 'a2', 'Agent', { subagent_type: 'implementer', description: 'Lane B' }),
        use(2, 's2', 'Skill', { skill: 'react' }, 'a2'),
        use(3, 's1', 'Skill', { skill: 'drizzle' }, 'a1'),
        result(4, 's1'),
        // A subagent started inside a subagent, and its skill, stay under the outermost one.
        use(5, 'a3', 'Agent', { subagent_type: 'Explore' }, 'a1'),
        use(6, 's3', 'Skill', { skill: 'zod' }, 'a3'),
      ],
      false,
    );
    expect(steps.map((step) => [step.description, step.children.map((c) => c.name)])).toEqual([
      ['Lane A', ['drizzle', 'Explore', 'zod']],
      ['Lane B', ['react']],
    ]);
    expect(steps[0]?.children[0]).toMatchObject({ status: 'done', endedAt: at(4) });
    expect(steps[0]?.children[0]).not.toHaveProperty('children');
  });

  it('keeps a step whose parent is unknown at the top level', () => {
    expect(deriveRunSteps([use(0, 's1', 'Skill', { skill: 'zod' }, 'gone')], true)).toMatchObject([
      { name: 'zod' },
    ]);
  });
});

describe('parseSubagentUsage', () => {
  it('reads tokens and tool uses from the usage block a subagent result ends with', () => {
    const content =
      'Done.\nagentId: a1 (use SendMessage…)\n<usage>subagent_tokens: 30406\ntool_uses: 8\nduration_ms: 14318</usage>';
    expect(parseSubagentUsage(content)).toEqual({ tokens: 30406, toolUses: 8 });
  });

  it('reads the older total_tokens name, and nothing without a block', () => {
    expect(parseSubagentUsage('<usage>total_tokens: 12\ntool_uses: 1</usage>')).toEqual({
      tokens: 12,
      toolUses: 1,
    });
    expect(parseSubagentUsage('no usage here')).toEqual({});
  });
});
