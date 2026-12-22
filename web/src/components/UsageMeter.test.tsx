import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test/renderWithProviders';
import { usage } from '../test/fixtures';
import { UsageMeter } from './UsageMeter';

describe('UsageMeter', () => {
  it('shows the tokens used, no warning', () => {
    renderWithProviders(<UsageMeter usage={usage()} />);
    expect(screen.getByText(/3\.2M \/ 20M tokens today/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '16');
    expect(screen.queryByText(/Near limit|Paused/)).not.toBeInTheDocument();
  });

  it('warns from 80 %', () => {
    renderWithProviders(<UsageMeter usage={usage({ todayTokens: 16_000_000 })} />);
    expect(screen.getByText(/Near limit \(80%\)/)).toBeInTheDocument();
  });

  it('shows Paused when the budget is reached', () => {
    renderWithProviders(<UsageMeter usage={usage({ todayTokens: 25_000_000, paused: true })} />);
    expect(screen.getByText(/Paused/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
    expect(screen.getByText(/Resets/)).toBeInTheDocument();
  });
});
