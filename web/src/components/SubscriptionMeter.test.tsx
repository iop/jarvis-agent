import type { SubscriptionDto } from '@jarvis/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usage } from '../test/fixtures';
import { renderWithProviders } from '../test/renderWithProviders';
import { SubscriptionMeter } from './SubscriptionMeter';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const subscription = (over: Partial<SubscriptionDto> = {}): SubscriptionDto => ({
  fiveHour: { utilization: 0.45, resetsAt: '2026-12-01T18:30:00.000Z', status: 'allowed' },
  sevenDay: { utilization: 0.27, resetsAt: '2026-12-06T21:00:00.000Z', status: 'allowed' },
  observedAt: '2026-12-01T09:59:00.000Z',
  ...over,
});

describe('SubscriptionMeter', () => {
  it('shows both windows with their bars and links to /usage', () => {
    renderWithProviders(
      <SubscriptionMeter subscription={subscription()} usage={usage()} now={NOW} />,
    );
    expect(screen.getByText('5h 45%')).toBeInTheDocument();
    expect(screen.getByText('Week 27%')).toBeInTheDocument();
    expect(screen.getByText(/^resets \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(screen.getByText(/^resets [A-Z][a-z]{2}$/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: '5-hour limit used' })).toHaveAttribute(
      'aria-valuenow',
      '45',
    );
    expect(screen.getByRole('progressbar', { name: 'Weekly limit used' })).toHaveAttribute(
      'aria-valuenow',
      '27',
    );
    expect(screen.getByRole('link')).toHaveAttribute('href', '/usage');
  });

  it('keeps Jarvis daily budget as a muted line', () => {
    renderWithProviders(
      <SubscriptionMeter subscription={subscription()} usage={usage()} now={NOW} />,
    );
    expect(screen.getByText(/Jarvis today 3\.2M \/ 20M/)).toBeInTheDocument();
  });

  it('skips a missing window and shows an expired one as unused', () => {
    renderWithProviders(
      <SubscriptionMeter
        subscription={subscription({
          fiveHour: { utilization: 0.9, resetsAt: '2026-12-01T09:00:00.000Z', status: 'allowed' },
          sevenDay: null,
        })}
        usage={usage()}
        now={NOW}
      />,
    );
    expect(screen.getByText('5h 0%')).toBeInTheDocument();
    expect(screen.queryByText(/Week/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^(Pro|Max|Ultra)$/)).not.toBeInTheDocument();
  });

  const resetFiveHour = subscription({
    fiveHour: { utilization: 0.18, resetsAt: '2026-11-30T01:30:00.000Z', status: 'allowed' },
  });

  it('on Ultra hides a 5-hour window that has reset, and names the plan', () => {
    renderWithProviders(
      <SubscriptionMeter subscription={resetFiveHour} plan="ultra" usage={usage()} now={NOW} />,
    );
    expect(screen.getByText('Ultra')).toBeInTheDocument();
    expect(screen.queryByText(/^5h/)).not.toBeInTheDocument();
    expect(screen.getByText('Week 27%')).toBeInTheDocument();
    expect(screen.getByText(/Jarvis today 3\.2M \/ 20M/)).toBeInTheDocument();
  });

  it('on Ultra still shows a 5-hour window the CLI reports as current', () => {
    renderWithProviders(
      <SubscriptionMeter subscription={subscription()} plan="ultra" usage={usage()} now={NOW} />,
    );
    expect(screen.getByText('5h 45%')).toBeInTheDocument();
    expect(screen.getByText(/^resets \d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it.each(['pro', 'max'] as const)(
    'on %s shows both windows, unused when there is no current report',
    (plan) => {
      renderWithProviders(
        <SubscriptionMeter
          subscription={subscription({ fiveHour: resetFiveHour.fiveHour, sevenDay: null })}
          plan={plan}
          usage={usage()}
          now={NOW}
        />,
      );
      expect(screen.getByText(plan === 'pro' ? 'Pro' : 'Max')).toBeInTheDocument();
      expect(screen.getByText('5h 0%')).toBeInTheDocument();
      expect(screen.getByText('Week 0%')).toBeInTheDocument();
      expect(screen.queryByText(/^resets/)).not.toBeInTheDocument();
    },
  );

  it('shows the plan windows before any run has reported limits', () => {
    renderWithProviders(
      <SubscriptionMeter subscription={null} plan="ultra" usage={usage()} now={NOW} />,
    );
    expect(screen.getByText('Week 0%')).toBeInTheDocument();
    expect(screen.queryByText(/^5h/)).not.toBeInTheDocument();
  });
});
