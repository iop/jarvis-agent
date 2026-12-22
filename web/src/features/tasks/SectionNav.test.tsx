import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { SectionNav } from './SectionNav';

const sections = [
  { id: 'a', label: 'Spec' },
  { id: 'b', label: 'Runs & tokens', hint: '1.3M tokens' },
];

const Where = () => <output>{useLocation().hash}</output>;

describe('SectionNav', () => {
  it('renders a link per section and marks the open one', () => {
    render(
      <MemoryRouter>
        <SectionNav sections={sections} active="a" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('navigation', { name: 'Task sections' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Spec' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Runs & tokens/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByText('1.3M tokens')).toBeInTheDocument();
  });

  it('puts the chosen section in the address', async () => {
    render(
      <MemoryRouter>
        <SectionNav sections={sections} active="a" />
        <Where />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('link', { name: /Runs & tokens/ }));
    expect(screen.getByRole('status')).toHaveTextContent('#b');
  });
});
