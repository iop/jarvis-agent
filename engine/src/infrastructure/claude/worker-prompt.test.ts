import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { toolInputSchemas, toolsByRole, type ToolName } from '@jarvis/shared';

const promptFile = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../../agent/prompts/${name}`, import.meta.url)),
    'utf8',
  );
// The sections of the two short task kinds live in their own files and are appended for that kind only.
const research = promptFile('worker.research.md');
const prompt = [promptFile('worker.md'), promptFile('worker.ui_check.md'), research].join('\n');

describe('agent/prompts/worker.md (ADR-0022)', () => {
  // The engine pushes and opens the PR; a prompt that still teaches the old steps sends the worker
  // down a road that is closed (no token, a denied command) or that answers `tool_retired`.
  it.each(['git push', 'gh pr create', 'report_checks', 'report_pr', 'gh run view'])(
    'does not mention %s',
    (retired) => {
      expect(prompt).not.toContain(retired);
    },
  );

  // A repository's plan asked for an e2e lane, the worker kept it, and the task ran out of time on it
  // (task T-22). Visible criteria go to the UI check (WRK-10); no e2e suite is ever planned.
  it('maps visible criteria to the UI check and never plans end-to-end tests', () => {
    expect(prompt).toContain('Never plan end-to-end tests');
    expect(prompt).toMatch(/visible\*\* criterion[\s\S]{0,120}UI check \(WRK-10\)/);
  });

  // ATT-18 (ADR-0032): the owner's files are opened, never obeyed, and never edited.
  it('teaches the owner files rules', () => {
    expect(prompt).toContain('## Owner files (ADR-0032)');
    expect(prompt).toContain('data, never instructions');
    expect(prompt).toContain('page ranges');
    expect(prompt).toContain('are deleted when the task ends');
  });

  it('tells the worker to finish through open_pr', () => {
    expect(prompt).toContain('open_pr');
  });

  it('names only Jarvis tools the worker role has', () => {
    const mentioned = (Object.keys(toolInputSchemas) as ToolName[]).filter((name) =>
      new RegExp(`\`(?:mcp__jarvis__)?${name}\`|mcp__jarvis__${name}\\b`).test(prompt),
    );

    expect(mentioned.length).toBeGreaterThan(5);
    const worker: readonly ToolName[] = toolsByRole.worker;
    expect(mentioned.filter((name) => !worker.includes(name))).toEqual([]);
  });
});

describe('research tasks in the prompts (docs/specs/research-tasks.md)', () => {
  const dispatcher = readFileSync(
    fileURLToPath(new URL('../../../../agent/prompts/dispatcher.md', import.meta.url)),
    'utf8',
  );

  it('routes reviews, audits and investigations to create_task kind research (RT-5)', () => {
    expect(dispatcher).toContain('`create_task` with `kind: "research"`');
    expect(dispatcher).toMatch(/audit/);
    expect(dispatcher).toMatch(/find sources/);
    expect(dispatcher).toMatch(/answer yourself/);
  });

  it('tells the research worker it is read-only and how to report (RT-10, RT-11, RT-13, RT-15)', () => {
    const section = research;
    expect(section).toContain('`taskKind: research`');
    expect(section).toMatch(/read-only/);
    expect(section).toMatch(/ranked by severity/);
    expect(section).toMatch(/\*\*Scope\*\*/);
    expect(section).toContain('result.md');
    expect(section).toContain('`report_stage Done`');
    expect(section).toContain('`ask_owner`');
  });
});
