# Attachments in the chat (images and PDF) — Implementation Plan

**Goal:** The owner pastes, drops or picks images and PDF files in the chat; they are stored on Jarvis's
disk until the task ends, and the dispatcher and the worker open them.

**Spec:** [`docs/specs/chat-attachments.md`](../specs/chat-attachments.md) (ATT-01…ATT-23).
**ADR:** [`0031`](../decisions/architecture/0032-chat-attachments-as-files-in-jarvis-home.md).

**Tech Stack:** TypeScript, Zod, Fastify (no new dependency), React, Vitest, React Testing Library,
Playwright.

## Global Constraints

- No new runtime dependency, no database migration.
- Stored names and types come from the engine only.
- Stored messages without `attachments` stay readable.
- UI follows the Graphite design system, both themes, phone layout included.
- English in code and docs. Conventional commits. Stage explicit paths only.

## Review Focus

1. **A file removed too early**: the task ends while a run reads it, a restart, a hold, a resumed session,
   a redeploy, a file sent after the end. Tests for ATT-21 and ATT-22.
2. **A delivery path that drops the files** (live worker, first run after the dispatcher, card reply,
   "Send now", forward). One test per path.
3. **A rolled-back message** must leave the upload usable and no file in the thread's directory.
4. **A hostile upload**: wrong magic bytes, a PDF served inline, oversized body, `../` in the name or id.
5. **Deleting** a message or thread removes exactly its files.
6. **Old data**: a thread written before this feature renders and runs unchanged.

---

### Task 0: Measure what a run can read

- [x] With the real `claude` CLI on the laptop, ask `claude -p` to `Read` PNG/JPEG files and PDF files (of 5 and of 30 pages) of about 1, 5 and 10 MB outside its working directory, as a dispatcher and as a worker would run. Note how a long PDF needs page ranges.
- [x] Record size limit, permission behaviour and rough token cost in `engine/LEARNINGS.md`; set the
      `maxFileMb` default accordingly and close the spec's first open question. In the engine task, check where `Done` is set and that a finished task is not updated again; close the second one.

### Task 1: Contracts (`shared`) — ATT-03, ATT-08, ATT-16

**Files:** `shared/src/api/threads.ts`, `shared/src/config.ts`, `shared/src/mcp.ts`,
`jarvis.config.example.json`; tests in `shared/src/api/api.test.ts`.

- [x] `AttachmentDtoSchema { id, name, contentType, sizeBytes }`; the five content types (four images and PDF) as an enum.
- [x] `PostMessageBodySchema { text, attachmentIds? }`: text or at least one id.
- [x] Owner message body: `attachments` defaulting to `[]`.
- [x] Config `attachments.maxFileMb`, `attachments.maxPerMessage`; the web needs both, so expose them
      on the config DTO.
- [x] `send_to_task` accepts optional `attachments: string[]`.

### Task 2: Store, upload, serve (`engine`) — ATT-08…ATT-13, ATT-19

**Files:** create `application/ports/attachment-store.ts`,
`infrastructure/attachments/file-attachment-store.ts`, `presentation/http/routes/attachments.ts`;
modify `infrastructure/config/jarvis-home.ts`, `presentation/http/server.ts`,
`application/conversation/{post-owner-message,delete-message,delete-thread}.ts`,
`application/create-application.ts`, `infrastructure/claude/run-files.ts`.

- [x] Port: `stage(bytes, declaredType, name)`, `claim(ids, threadId)`, `read(threadId, id)`,
      `pathOf(threadId, attachment)`, `removeMessageFiles`, `removeThread`, `sweepStaging(olderThan)`.
- [x] Adapter tests first: magic bytes, id validation, claim and rollback, sweep.
- [x] Routes with their own body limit and raw parsers, scoped to the upload route; HTTP tests for the
      owner guard, `nosniff`, a foreign thread id.
- [x] Claim inside `PostOwnerMessage`; files-only title ("Attachment") and card answer text.
- [x] Removal on message and thread delete; `pending` sweep older than 24 hours; release sweep: delete
      the files of messages sent before a task ended, when no run of the thread is running (ATT-21,
      ATT-22); archive of a thread without an active task deletes all (ATT-23); one interval job in
      `presentation/timers`
      (`presentation/timers`).
- [x] `Edit`/`Write` deny rules for the attachments directory.

### Task 3: Into the runs (`engine`, `agent`) — ATT-14…ATT-18

**Files:** create `application/runs/owner-input.ts`; modify `application/runs/{start-run,run-scheduler,
run-prompt}.ts`, `application/tasks/{answer-question,answer-decision}.ts`,
`application/conversation/send-to-task.ts`, `presentation/mcp/server.ts`,
`agent/prompts/{dispatcher,worker}.md`.

- [x] `ownerInputText(message, pathOf)`: text, then `Attached images (open each with Read):` and one
      line per file; a missing file is named as unavailable; a PDF line says to read it in page ranges when it has more than 10 pages.
- [x] Use it for the dispatcher's first message, a worker's pending input and `handle.send`.
- [x] A worker session's first run lists earlier thread files under `## Thread attachments`.
- [x] Card replies: the queued message keeps its attachments; check each answer path.
- [x] `send_to_task` copies the named attachments onto the forwarded message; refuses foreign ids.
- [x] Prompt rules of ATT-18.

### Task 4: Composer and thread (`web`) — ATT-01…ATT-07

**Files:** `web/src/features/chat/{Composer,NewThread,ThreadView}.tsx`,
`web/src/features/chat/messages/MessageItem.tsx`, new
`web/src/features/chat/{AttachmentTray.tsx,useAttachments.ts}`, `web/src/api/{client,queries}.ts`,
CSS modules.

- [x] `client.ts`: raw upload with `X-Jarvis-Owner: 1`.
- [x] `useAttachments`: paste, drop, pick; limits; upload state; remove; restore after a failed send.
- [x] Drag and drop: a drop target over the thread and the new-thread screen (ATT-20); images and PDF only.
- [x] Thumbnails in the composer and in the owner bubble; a PDF card with name and size and a download; full view on open; placeholder "removed after the task ended".
- [x] RTL tests per ATT requirement; keyboard and accessible names.

### Task 5: End to end and docs

- [x] Playwright (written as `web/e2e/07-attachments.spec.ts`, passed locally, 2026-12-06): pick an image, drop a PDF, send, see both in the thread, reload; end the task and see the placeholders; extend the accessibility spec.
- [x] Delivery of the path is asserted in `engine/src/application/runs/owner-input.test.ts` (dispatcher first
      message, live worker stdin, worker first run, `send_to_task`); the fake `claude` fixture was not extended.
- [x] `docs/architecture/deployment.md` §6: say that attachments are not backed up on purpose.
- [x] `STATUS.md`, module `LEARNINGS.md`, spec and ADR status.

## Verification

```sh
pnpm --filter @jarvis/shared test && pnpm --filter @jarvis/shared typecheck
pnpm --filter @jarvis/engine test:unit && pnpm --filter @jarvis/engine typecheck
pnpm --filter @jarvis/web test && pnpm --filter @jarvis/web typecheck
pnpm --filter @jarvis/web e2e
```

By hand after the deploy: send a screenshot from the laptop and a photo from the phone, ask what is in
each, start a task with a screenshot and confirm the worker opened it.

## Order and risk

Tasks 0 → 1 → 2 → 3 → 4 → 5, one draft PR. Task 3 carries the most risk: there are several delivery
paths. Task 4 depends only on Tasks 1 and 2.
