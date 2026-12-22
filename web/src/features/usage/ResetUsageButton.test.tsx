import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { FakeEventSource } from '../../test/FakeEventSource';
import { stubFetch } from '../../test/fakeFetch';
import { usage } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';
import { ResetUsageButton } from './ResetUsageButton';

describe('ResetUsageButton', () => {
  it('asks first and posts nothing when cancelled', async () => {
    const fetch = stubFetch({});
    renderWithProviders(<ResetUsageButton />);
    FakeEventSource.current.open();
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('posts the reset after confirming', async () => {
    const fetch = stubFetch({ 'POST /api/usage/reset': usage({ todayTokens: 0 }) });
    renderWithProviders(<ResetUsageButton />);
    FakeEventSource.current.open();
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset usage' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/usage/reset',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });

  it('is disabled while the engine is not live', () => {
    renderWithProviders(<ResetUsageButton />);
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
  });
});
