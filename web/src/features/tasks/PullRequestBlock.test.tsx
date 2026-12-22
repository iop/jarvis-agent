import type { TaskDetailDto } from '@jarvis/shared';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PullRequestBlock } from './PullRequestBlock';

const check = (status: 'passed' | 'skipped', run: number) => ({
  name: 'CodeRabbit',
  status,
  durationMs: null,
  url: `https://github.com/acme/repo/runs/${run}`,
});

// Only the fields PullRequestBlock reads.
const task = {
  counters: {
    checks: { used: 0, max: 3 },
    ciFixes: { used: 0, max: 2 },
    reviews: { used: 0, max: 3 },
  },
  pullRequest: {
    number: 5,
    url: 'https://github.com/acme/repo/pull/5',
    headSha: '67edc8b39c3d013745947d3c2220623122474e2c',
    checks: [check('passed', 3)],
    earlierChecks: [check('skipped', 2), check('passed', 1)],
    review: 'pending',
    comments: [],
    lastCheckedAt: null,
  },
} as unknown as TaskDetailDto;

describe('PullRequestBlock', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders a check that repeats across earlier commits once per commit, without a React key warning', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<PullRequestBlock task={task} />);

    expect(screen.getAllByText('CodeRabbit')).toHaveLength(3);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
