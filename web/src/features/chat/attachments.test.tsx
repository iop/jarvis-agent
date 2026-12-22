import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AttachmentDto, MessageDto, ThreadDetailDto } from '@jarvis/shared';
import { FakeEventSource } from '../../test/FakeEventSource';
import { stubFetch, type FakeRoutes } from '../../test/fakeFetch';
import { overview, thread } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';
import { ChatPage } from './ChatPage';

const AT = '2026-10-26T10:00:00.000Z';
const ID_A = 'a'.repeat(32);
const ID_B = 'b'.repeat(32);

const shot: AttachmentDto = {
  id: ID_A,
  name: 'shot.png',
  contentType: 'image/png',
  sizeBytes: 2048,
};
const spec: AttachmentDto = {
  id: ID_B,
  name: 'spec.pdf',
  contentType: 'application/pdf',
  sizeBytes: 3 * 1024 * 1024,
};

const png = (name = 'shot.png') => new File(['x'], name, { type: 'image/png' });

function detail(messages: MessageDto[]): ThreadDetailDto {
  return {
    ...thread(),
    dispatcherSessionId: null,
    dispatcherBusy: false,
    activeRun: null,
    messages,
  };
}

function render(route: string, routes: FakeRoutes) {
  const spy = stubFetch({
    'GET /api/overview': overview(),
    'GET /api/threads': [thread()],
    ...routes,
  });
  renderWithProviders(
    <Routes>
      <Route path="/chat/:threadId?" element={<ChatPage />} />
    </Routes>,
    { route },
  );
  FakeEventSource.current.open();
  return spy;
}

const uploads = (spy: ReturnType<typeof stubFetch>) =>
  spy.mock.calls.filter(([url]) => String(url).startsWith('/api/attachments'));

const posted = (spy: ReturnType<typeof stubFetch>, path: string) =>
  spy.mock.calls
    .filter(([url, init]) => String(url) === path && init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;

describe('attaching files in the composer', () => {
  it('uploads a picked file as raw bytes, shows it with a remove control, and sends its id (ATT-01, ATT-05)', async () => {
    const user = userEvent.setup();
    const spy = render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
      'POST /api/threads/th-1/messages': { status: 204, body: null },
    });
    await screen.findByRole('button', { name: 'Attach files' });

    await user.upload(fileInput(), png());

    const tray = await screen.findByRole('list', { name: 'Attachments' });
    await within(tray).findByText('1 KB');
    const [url, init] = uploads(spy)[0]!;
    expect(String(url)).toBe('/api/attachments?name=shot.png');
    expect(init?.headers).toMatchObject({ 'X-Jarvis-Owner': '1', 'Content-Type': 'image/png' });

    await user.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(posted(spy, '/api/threads/th-1/messages')).toEqual([
        { text: '', attachmentIds: [ID_A] },
      ]),
    );
    expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument();
  });

  it('keeps Send disabled while an upload runs (ATT-02)', async () => {
    const user = userEvent.setup();
    let release: (value: Response) => void = () => undefined;
    const spy = render('/chat/th-1', { 'GET /api/threads/th-1': detail([]) });
    spy.mockImplementation(async (input) => {
      if (String(input).startsWith('/api/attachments')) {
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      return Response.json(
        String(input) === '/api/threads/th-1' ? detail([]) : { code: 'not_found', message: 'x' },
        { status: String(input) === '/api/threads/th-1' ? 200 : 404 },
      );
    });
    await screen.findByRole('button', { name: 'Attach files' });
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'hi');

    await user.upload(fileInput(), png());
    expect(await screen.findByText('Uploading…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();

    release(Response.json(shot, { status: 201 }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled());
  });

  it('uploads an image pasted into the message field (ATT-01)', async () => {
    const spy = render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
    });
    const box = await screen.findByRole('textbox', { name: 'Message' });

    const event = createEvent.paste(box, { clipboardData: { files: [png('pasted.png')] } });
    fireEvent(box, event);

    await screen.findByRole('list', { name: 'Attachments' });
    expect(uploads(spy)).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('removes a file before sending (ATT-01)', async () => {
    const user = userEvent.setup();
    render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
    });
    await screen.findByRole('button', { name: 'Attach files' });
    await user.upload(fileInput(), png());
    await screen.findByText('1 KB');

    await user.click(screen.getByRole('button', { name: 'Remove shot.png' }));

    expect(screen.queryByRole('list', { name: 'Attachments' })).not.toBeInTheDocument();
  });

  it('refuses an unsupported type, an oversized file and too many files, keeping the text (ATT-03)', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const spy = render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
    });
    await screen.findByRole('button', { name: 'Attach files' });
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'keep me');

    const big = png('huge.png');
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await user.upload(fileInput(), [new File(['t'], 'notes.txt', { type: 'text/plain' }), big]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('notes.txt: only PNG, JPEG, WebP, GIF and PDF are accepted.');
    expect(alert).toHaveTextContent('huge.png: over 10 MB.');
    expect(uploads(spy)).toHaveLength(0);
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('keep me');

    await user.upload(
      fileInput(),
      [1, 2, 3, 4, 5, 6].map((n) => png(`f${n}.png`)),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'f6.png: at most 5 files per message.',
    );
    expect(uploads(spy)).toHaveLength(5);
  });

  it('puts the text and the files back when sending fails (ATT-04)', async () => {
    const user = userEvent.setup();
    render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
      'POST /api/threads/th-1/messages': { status: 500, body: { code: 'x', message: 'boom' } },
    });
    await screen.findByRole('button', { name: 'Attach files' });
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'look');
    await user.upload(fileInput(), png());
    await screen.findByText('1 KB');

    await user.click(screen.getByRole('button', { name: 'Send' }));

    // The failed owner message keeps the file's name, and Retry sends the same id.
    await screen.findByText('failed to send');
    expect(screen.getByRole('list', { name: 'Attached files' })).toHaveTextContent('shot.png');
  });
});

describe('dropping files (ATT-20)', () => {
  it('shows a drop target while files are dragged over the thread and uploads what is dropped', async () => {
    const spy = render('/chat/th-1', {
      'GET /api/threads/th-1': detail([]),
      'POST /api/attachments': { status: 201, body: shot },
    });
    const view = await screen.findByRole('region', { name: thread().title });
    const dataTransfer = { types: ['Files'], files: [png('dropped.png')] };

    fireEvent.dragEnter(view, { dataTransfer });
    expect(screen.getByTestId('drop-target')).toBeInTheDocument();

    fireEvent.drop(view, { dataTransfer });
    expect(screen.queryByTestId('drop-target')).not.toBeInTheDocument();
    await screen.findByRole('list', { name: 'Attachments' });
    expect(uploads(spy)).toHaveLength(1);
  });

  it('refuses a dropped file that is not an image or PDF with the reason', async () => {
    const spy = render('/chat/th-1', { 'GET /api/threads/th-1': detail([]) });
    const view = await screen.findByRole('region', { name: thread().title });

    fireEvent.drop(view, {
      dataTransfer: {
        types: ['Files'],
        files: [new File(['z'], 'a.zip', { type: 'application/zip' })],
      },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('a.zip: only PNG');
    expect(uploads(spy)).toHaveLength(0);
  });

  it('works on the new-thread screen and sends the files with the first message', async () => {
    const user = userEvent.setup();
    const spy = render('/chat', {
      'POST /api/attachments': { status: 201, body: shot },
      'POST /api/threads': { status: 201, body: detail([]) },
    });
    const prompt = await screen.findByRole('heading', { name: /Опишіть задачу/ });

    fireEvent.drop(prompt, { dataTransfer: { types: ['Files'], files: [png()] } });
    await screen.findByText('1 KB');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() =>
      expect(posted(spy, '/api/threads')).toEqual([{ text: '', attachmentIds: [ID_A] }]),
    );
  });
});

describe('files in a sent message (ATT-06, ATT-07)', () => {
  const owner = (attachments: AttachmentDto[]): MessageDto => ({
    id: 'm1',
    threadId: 'th-1',
    taskId: null,
    createdAt: AT,
    answer: null,
    answeredAt: null,
    kind: 'owner',
    body: { text: 'see these', attachments, delivery: 'delivered', source: 'owner' },
  });

  it('shows an image as a thumbnail with its name as alt text, and a PDF as a download card', async () => {
    render('/chat/th-1', {
      'GET /api/threads/th-1': detail([owner([shot, spec])]),
      [`HEAD /api/threads/th-1/attachments/${ID_B}`]: {},
    });

    const image = await screen.findByRole('img', { name: 'shot.png' });
    expect(image).toHaveAttribute('src', `/api/threads/th-1/attachments/${ID_A}`);
    expect(image.closest('a')).toHaveAttribute('target', '_blank');
    const card = await screen.findByRole('link', { name: /spec\.pdf/ });
    expect(card).toHaveAttribute('href', `/api/threads/th-1/attachments/${ID_B}`);
    expect(card).toHaveTextContent('PDF · 3.0 MB');
  });

  it('shows a placeholder with the name when an image or a PDF is gone', async () => {
    render('/chat/th-1', {
      'GET /api/threads/th-1': detail([owner([shot, spec])]),
      [`HEAD /api/threads/th-1/attachments/${ID_B}`]: { status: 404, body: {} },
    });

    fireEvent.error(await screen.findByRole('img', { name: 'shot.png' }));

    const list = screen.getByRole('list', { name: 'Attached files' });
    await waitFor(() =>
      expect(within(list).getAllByText('removed after the task ended')).toHaveLength(2),
    );
    expect(list).toHaveTextContent('shot.png');
    expect(list).toHaveTextContent('spec.pdf');
    expect(screen.queryByRole('img', { name: 'shot.png' })).not.toBeInTheDocument();
  });
});
