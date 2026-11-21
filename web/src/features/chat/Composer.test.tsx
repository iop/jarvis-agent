import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer';

/** Just enough of the Web Speech API for the dictation button; the test drives the events. */
class FakeRecognition {
  static last: FakeRecognition | undefined;
  lang = '';
  continuous = true;
  interimResults = true;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  constructor() {
    FakeRecognition.last = this;
  }
}

function Harness({ onSend }: { onSend: (text: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <Composer value={value} onValueChange={setValue} onSend={onSend} offline={false} paused={false} />
  );
}

describe('Composer dictation', () => {
  beforeEach(() => {
    FakeRecognition.last = undefined;
    localStorage.clear();
  });
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  });

  it('shows no dictation button where the browser has no speech recognition', () => {
    render(<Harness onSend={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Dictate message' })).toBeNull();
  });

  it('puts the recognised words into the field and does not send them', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    const rec = FakeRecognition.last!;
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(rec.continuous).toBe(false);
    expect(screen.getByRole('button', { name: 'Stop dictation' })).toHaveAttribute('aria-pressed', 'true');

    act(() => rec.onresult?.({ results: [[{ transcript: 'покажи расходы' }]] }));
    act(() => rec.onend?.());

    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('покажи расходы');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Dictate message' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('adds the dictated words after text that is already typed', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<Harness onSend={vi.fn()} />);
    const user = userEvent.setup();

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'привет');
    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    act(() => FakeRecognition.last!.onresult?.({ results: [[{ transcript: 'мир' }]] }));

    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('привет мир');
  });

  it('reports a failed recognition as text, not only by colour', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<Harness onSend={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    act(() => FakeRecognition.last!.onerror?.({ error: 'not-allowed' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Voice input failed: not-allowed');
  });

  it('offers English, Ukrainian and Russian, with Russian selected by default', () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<Harness onSend={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Ukrainian' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Russian' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts recognition in the language picked before the press', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<Harness onSend={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'English' }));
    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    expect(FakeRecognition.last!.lang).toBe('en-US');
    act(() => FakeRecognition.last!.onend?.());

    await user.click(screen.getByRole('button', { name: 'Ukrainian' }));
    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    expect(FakeRecognition.last!.lang).toBe('uk-UA');
  });

  it('remembers the picked language in this browser', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const first = render(<Harness onSend={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Ukrainian' }));
    first.unmount();

    render(<Harness onSend={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Ukrainian' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('does not let the language change while recording', async () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    render(<Harness onSend={vi.fn()} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Dictate message' }));
    expect(screen.getByRole('button', { name: 'English' })).toBeDisabled();
  });
});
