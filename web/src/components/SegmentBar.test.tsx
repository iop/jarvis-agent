import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SegmentBar } from './SegmentBar';

describe('SegmentBar', () => {
  it('shows seven labelled segments with words for their state', () => {
    render(<SegmentBar stage="Implementing" />);
    const items = within(screen.getByRole('list', { name: 'Task progress' })).getAllByRole(
      'listitem',
    );
    expect(items.map((item) => item.textContent)).toEqual([
      '✓Context (done)',
      '✓Spec (done)',
      '✓Plan (done)',
      '●Impl (in progress)',
      '○Verify (not started)',
      '○Review (not started)',
      '○PR (not started)',
    ]);
    expect(screen.getByText('3 of 7 stages done.')).toBeInTheDocument();
  });

  it('marks only the current segment as the current step', () => {
    render(<SegmentBar stage="Spec Review" />);
    const current = screen
      .getAllByRole('listitem')
      .filter((i) => i.getAttribute('aria-current') === 'step');
    expect(current.map((i) => i.textContent)).toEqual([
      '●Spec (in progress)',
      '●Plan (in progress)',
    ]);
  });

  it('shows nothing started for a halted task', () => {
    render(<SegmentBar stage="Failed" />);
    expect(screen.getByText('0 of 7 stages done.')).toBeInTheDocument();
  });

  it('lists the seven labels in order', () => {
    render(<SegmentBar stage="Context" />);
    const labels = screen
      .getAllByRole('listitem')
      .map((i) => i.textContent?.replace(/^[✓●○]/, '').replace(/ \(.*\)$/, ''));
    expect(labels).toEqual(['Context', 'Spec', 'Plan', 'Impl', 'Verify', 'Review', 'PR']);
  });

  it.each([
    ['Intake', '0 of 7 stages done.'],
    ['Context', '0 of 7 stages done.'],
    ['Spec Review', '1 of 7 stages done.'],
    ['Verifying', '4 of 7 stages done.'],
    ['PR Open', '6 of 7 stages done.'],
    ['Done', '7 of 7 stages done.'],
  ] as const)('says %s is "%s" in hidden text', (stage, text) => {
    render(<SegmentBar stage={stage} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it.each(['Blocked', 'Failed', 'Cancelled'] as const)(
    'has no current segment when %s',
    (stage) => {
      render(<SegmentBar stage={stage} />);
      const current = screen
        .getAllByRole('listitem')
        .filter((i) => i.getAttribute('aria-current') === 'step');
      expect(current).toEqual([]);
    },
  );

  it('shows every segment done for a finished task', () => {
    render(<SegmentBar stage="Done" />);
    for (const item of screen.getAllByRole('listitem')) expect(item).toHaveTextContent('(done)');
  });

  it('shows only the research stages for a research task (RT-16)', () => {
    render(<SegmentBar stage="Context" kind="research" />);
    const items = within(screen.getByRole('list', { name: 'Task progress' })).getAllByRole(
      'listitem',
    );
    expect(items.map((item) => item.textContent)).toEqual([
      '✓Intake (done)',
      '●Researching (in progress)',
      '○Done (not started)',
    ]);
    expect(screen.getByText('1 of 3 stages done.')).toBeInTheDocument();
  });
});
