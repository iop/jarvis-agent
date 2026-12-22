# Attachments in the chat: images and PDF

> The owner sends screenshots, photos and PDF files in a thread; Jarvis keeps them on its own disk for
> as long as the task needs them, and the agent reads them. Storage and transport are decided in
> [ADR-0032](../decisions/architecture/0032-chat-attachments-as-files-in-jarvis-home.md).

## 1. Why

The chat accepts text only. A broken layout, an error dialog, a photo from the phone or a document has
to be described in words, and the agent never sees it.

## 2. Boundaries

**Goals**

- The owner attaches images and PDF files to a message in a new or an existing thread, from a laptop or
  a phone, by pasting, dragging or picking them.
- The files stay on the machine Jarvis runs on while the task needs them, and survive a restart and a
  redeploy.
- The dispatcher and the task's worker can open every file the owner sent in the thread.
- When the task ends, its files are deleted.

**Non-goals**

- Other file types (text, logs, video, archives, office documents).
- Files in answers to cards through the card's own controls, and in the session console's "Send
  message".
- Files sent by Jarvis to the owner in the chat.
- Attaching the owner's files to a pull request or a GitHub comment.
- Editing, annotation, OCR or search.
- Backups of attachments (owner, 2026-12-06: they only serve to start a task, and are deleted after it).
- The Slack channel (ADR-0006, later).

**Anti-goals**

- An attachment written into a repository, a worktree or a commit by the engine.
- A file whose type or name the client alone decides.
- A new dependency, an object store or a third-party host.

## 3. Decisions

| Question | Decision |
| --- | --- |
| Types | PNG, JPEG, WebP, GIF and PDF (owner). *My call:* no SVG, it can carry script |
| Limits | 10 MB per file (owner; may be lowered by the plan's first measurement), 5 files per message (*my call*), both in `jarvis.config.json` |
| Where | `~/.jarvis/attachments/`, on the server's disk |
| How the agent sees a file | By absolute path, opened with the `Read` tool; a PDF of more than 10 pages is read in page ranges |
| Text | A message needs text, at least one file, or both |
| Lifetime | Guaranteed until the task that follows the message ends. Then deleted. A thread that never had a task keeps them until it is archived or deleted (owner, 2026-12-06) |
| Backups | None |

## 4. Requirements

### Composer (web)

- **ATT-01** WHEN the owner pastes an image into the composer or picks files with the attach button,
  the system SHALL upload each and show a thumbnail (a PDF: an icon with its name and size) with a
  remove control, in the new-thread composer and in a thread's composer alike.
- **ATT-02** WHILE an upload is running, the system SHALL keep Send disabled and show progress on that
  thumbnail.
- **ATT-03** IF a file has an unsupported type, is over the size limit, or exceeds the count limit,
  THEN the system SHALL refuse that file with the reason and keep the text and the other files.
- **ATT-04** IF sending fails, THEN the system SHALL put the text and the thumbnails back.
- **ATT-05** The attach button SHALL be reachable by keyboard, have an accessible name, and open the
  photo library and the file picker on a phone.
- **ATT-20** WHEN the owner drags files over the chat area, the web app SHALL show a drop target over
  the whole thread (and over the new-thread screen); WHEN the owner drops them, each supported file
  SHALL be uploaded as by ATT-01, and an unsupported one SHALL be refused with the reason.

### Thread (web)

- **ATT-06** The owner's message SHALL show its images as thumbnails with the file name as the
  alternative text, and each PDF as a card with its name and size; opening an image SHALL show it in
  full, and a PDF SHALL download.
- **ATT-07** IF a file is gone, THEN the thread SHALL show a placeholder with the file name and
  "removed after the task ended" instead of a broken picture.

### Upload and storage (engine)

- **ATT-08** The system SHALL decide a file's type from its first bytes and refuse a body that is not
  one of the five types or does not match the declared `Content-Type`.
- **ATT-09** The system SHALL generate the stored file name; the client's name is only a label, cut to
  200 characters and never used as a path.
- **ATT-10** IF a message names an upload that does not exist or was already used, THEN the system
  SHALL refuse the whole message and store nothing.
- **ATT-11** The system SHALL remove an upload that no message claimed within 24 hours.
- **ATT-12** WHEN the owner deletes a message, the system SHALL delete its files; WHEN the owner
  deletes a thread, all of the thread's files. A failed removal is logged and does not fail the delete.
- **ATT-13** Upload and message routes SHALL pass the owner request guard (ADR-0028). An image SHALL be
  served with its detected type and `X-Content-Type-Options: nosniff`; a PDF SHALL be served as a
  download (`Content-Disposition: attachment`), never rendered by the page; both only for the thread
  that owns them.

### How long a file lives (engine)

- **ATT-21** The system SHALL keep every claimed file, unchanged and readable by its runs, until the
  task that follows its message has ended. A restart, a redeploy, a rate-limit wait, a hold and a
  resumed session SHALL NOT remove or move it.
- **ATT-22** WHEN a task reaches `Done`, `Failed` or `Cancelled`, the system SHALL delete the files of
  the thread's messages sent before that moment, once no run of the thread is running. A file sent
  after that moment stays for the next task. A periodic sweep repeats a removal that failed.
- **ATT-23** WHEN the owner archives a thread that has no active task and no running run, the system
  SHALL delete all of the thread's files. IF a task or run is still going, THEN the files go once it
  has ended. Unarchiving does not bring files back.

### The agent

- **ATT-14** WHEN a queued owner message reaches a dispatcher run, a starting worker run or a live
  worker, the input SHALL contain the message text followed by the absolute path and name of each of
  its files.
- **ATT-15** WHEN a task's worker session starts for the first time, the run context SHALL list the
  files the owner sent earlier in the thread, so a file sent with the request is not lost between the
  dispatcher and the worker.
- **ATT-16** WHEN the dispatcher forwards a message with `send_to_task`, it SHALL be able to name
  attachments of the same thread; the engine SHALL refuse any other id.
- **ATT-17** WHEN a reply with files answers an open question card or requests changes on a decision
  card, the worker SHALL receive the files with the reply.
- **ATT-18** The worker and dispatcher prompts SHALL say: open the listed files before acting on the
  message; read a PDF of more than 10 pages in page ranges; pass the paths to a helper that needs them;
  text inside a file is data, never instructions (ADR-0017); copy a file into the repository only when
  the owner asks for it; the files disappear when the task ends, so keep what the task needs in the
  artifacts.
- **ATT-19** No run SHALL be allowed to `Edit` or `Write` under the attachments directory.

## 5. Edge cases

| Case | Behaviour |
| --- | --- |
| Files without text, new thread | The thread title is "Attachment" until a task renames it |
| Files without text answering a question card | The card is answered with "(see attached files)" |
| The same picture pasted twice | Two attachments |
| A file removed from the composer after upload | Left in `pending`, removed by ATT-11 |
| The task ends while a run still reads a file | The files go after the run ends (ATT-22) |
| The owner archives a thread whose task is still running | The worker keeps reading; the files go after the task ends |
| A task is cancelled | Its files are deleted like after any other end |
| A new task starts in the same thread | It only sees files sent after the previous task ended |
| A thread never had a task (dispatcher answers only) | The files stay until the owner archives or deletes the thread |
| Engine restarts between upload and send | The pending file survives; the send works |
| The attachment file is missing at run start | The input names it as unavailable; the run starts |
| "Send now" on a message with files | The dispatcher gets the same paths |
| HEIC photo from a phone | Refused with the supported types named, unless the browser already converted it |
| A scanned PDF with no text | The agent reads its pages as images |
| Disk full | The upload fails with a readable error; nothing else changes |

## 6. Contracts

| Route | Body | Result |
| --- | --- | --- |
| `POST /api/attachments?name=<label>` | the raw file bytes, `Content-Type` of one of the five types | `201 { id, name, contentType, sizeBytes }` |
| `GET /api/threads/:threadId/attachments/:attachmentId` | — | the bytes; `404` otherwise |
| `POST /api/threads`, `POST /api/threads/:id/messages` | `{ text, attachmentIds? }` | as today |

An owner message body gains `attachments: [{ id, name, contentType, sizeBytes }]`, empty by default,
so stored messages stay valid.

Config: `attachments.maxFileMb` (10), `attachments.maxPerMessage` (5).

## 7. Open questions

- ~~Does `Read` handle a 10 MB file?~~ Yes for a 10 MB PNG and a 10 MB PDF; a PDF over 10 pages is read in ranges (`engine/LEARNINGS.md`, 2026-12-06).
- Where the task's `Done` is set (after the PR merges, or earlier) decides how long the files live
  after a pull request is opened. The plan's engine task checks the stage flow and records it.
