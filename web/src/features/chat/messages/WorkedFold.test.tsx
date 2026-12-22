import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { WorkedFold } from './WorkedFold';

describe('WorkedFold', () => {
  it('is collapsed at first and names the duration', () => {
    render(
      <WorkedFold durationMs={41_000}>
        <p>inner</p>
      </WorkedFold>,
    );
    const toggle = screen.getByRole('button', { name: /Worked for 41s/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('inner')).not.toBeVisible();
  });

  it.each([
    [125_000, 'Worked for 2m 05s'],
    [3_780_000, 'Worked for 1h 03m'],
  ])('formats %i ms', (ms, label) => {
    render(
      <WorkedFold durationMs={ms}>
        <p>inner</p>
      </WorkedFold>,
    );
    expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
  });

  it('opens and closes with Enter and Space, pointing aria-controls at its body', async () => {
    const user = userEvent.setup();
    render(
      <WorkedFold durationMs={1000}>
        <p>inner</p>
      </WorkedFold>,
    );
    const toggle = screen.getByRole('button', { name: /Worked for/ });
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('inner')).toBeVisible();
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toContainElement(
      screen.getByText('inner'),
    );
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('inner')).not.toBeVisible();
  });
});
