import { describe, expect, it } from 'vitest';
import { pathsDefiningChecks, resolveCheckCommands } from './checks.js';

describe('resolveCheckCommands', () => {
  const agentsMd = ['pnpm lint', 'pnpm test', 'pnpm e2e'];

  it('falls back to all of AGENTS.md when the worker passes nothing', () => {
    for (const proposed of [undefined, [], ['  ']]) {
      expect(resolveCheckCommands({ agentsMd, proposed })).toEqual({
        ok: true,
        commands: agentsMd,
        source: 'agents_md',
        unlisted: [],
      });
    }
  });

  it('takes the worker list as it is, in its order, when AGENTS.md has commands too', () => {
    expect(resolveCheckCommands({ agentsMd, proposed: ['pnpm test', 'pnpm lint'] })).toEqual({
      ok: true,
      commands: ['pnpm test', 'pnpm lint'],
      source: 'worker',
      unlisted: [],
    });
  });

  it('marks the worker commands AGENTS.md does not name, for the owner to see', () => {
    // quick-blog: AGENTS.md says "`npm test` in `client/` or `server/`", which reads as a root `npm test`.
    expect(
      resolveCheckCommands({
        agentsMd: ['npm test'],
        proposed: ['cd server && npm test', 'cd client && npm test', 'npm test'],
      }),
    ).toEqual({
      ok: true,
      commands: ['cd server && npm test', 'cd client && npm test', 'npm test'],
      source: 'worker',
      unlisted: ['cd server && npm test', 'cd client && npm test'],
    });
  });

  it('compares after trimming', () => {
    expect(resolveCheckCommands({ agentsMd: [' pnpm test '], proposed: ['pnpm test  '] })).toEqual({
      ok: true,
      commands: ['pnpm test'],
      source: 'worker',
      unlisted: [],
    });
  });

  it('takes the worker list when AGENTS.md has none, every command unlisted', () => {
    expect(resolveCheckCommands({ agentsMd: [], proposed: ['make test'] })).toEqual({
      ok: true,
      commands: ['make test'],
      source: 'worker',
      unlisted: ['make test'],
    });
  });

  it('requires a list when neither side has one', () => {
    for (const proposed of [undefined, [], ['  ']]) {
      expect(resolveCheckCommands({ agentsMd: [], proposed })).toEqual({
        ok: false,
        reason: 'checks_required',
      });
    }
  });

  it('removes duplicates and keeps the order', () => {
    expect(
      resolveCheckCommands({ agentsMd: ['a', 'b', 'a', 'c'], proposed: undefined }),
    ).toMatchObject({ commands: ['a', 'b', 'c'] });
    expect(resolveCheckCommands({ agentsMd: [], proposed: ['x', 'y', 'x'] })).toMatchObject({
      commands: ['x', 'y'],
    });
    expect(resolveCheckCommands({ agentsMd: ['a', 'b'], proposed: ['b', 'b', 'a'] })).toMatchObject(
      { commands: ['b', 'a'] },
    );
  });
});

describe('pathsDefiningChecks', () => {
  it('returns the files that define the checks, in the given order', () => {
    const files = [
      'src/app.ts',
      'package.json',
      'web/package.json',
      'Makefile',
      'pyproject.toml',
      'Cargo.toml',
      '.github/workflows/ci.yml',
      'AGENTS.md',
      'tsconfig.json',
      'engine/tsconfig.build.json',
      'vitest.config.ts',
      'jest.config.js',
      'eslint.config.mjs',
      'README.md',
    ];
    expect(pathsDefiningChecks(files)).toEqual(
      files.filter((f) => f !== 'src/app.ts' && f !== 'README.md'),
    );
  });

  it('ignores look-alikes', () => {
    expect(
      pathsDefiningChecks([
        'src/package.json.ts',
        'docs/AGENTS.md',
        'github/workflows/ci.yml',
        '.github/workflows/',
        '.github/CODEOWNERS',
        'tsconfig.ts',
        'my-vitest.config.ts',
        'src/Makefile.md',
      ]),
    ).toEqual([]);
  });

  it('copes with ./ prefixes and an empty list', () => {
    expect(pathsDefiningChecks(['./package.json'])).toEqual(['./package.json']);
    expect(pathsDefiningChecks([])).toEqual([]);
  });
});
