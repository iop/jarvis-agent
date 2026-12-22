import { createReadStream } from 'node:fs';
import { ATTACHMENT_CONTENT_TYPES } from '@jarvis/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { Application } from '../../../application/index.js';

/** A hard ceiling for the body parser; the configured `attachments.maxFileMb` is checked first, from the header. */
const BODY_CEILING_BYTES = 64 * 1024 * 1024;

/** ADR-0032: upload one file as the raw body, and read it back by thread and id. */
export function attachmentRoutes(app: Application): FastifyPluginAsync {
  return async (http) => {
    // Only these five types have a body parser: any other `Content-Type` is a 415 before a byte is read.
    http.addContentTypeParser(
      [...ATTACHMENT_CONTENT_TYPES],
      { parseAs: 'buffer', bodyLimit: BODY_CEILING_BYTES },
      (_request, body, done) => done(null, body),
    );

    http.post<{ Querystring: { name?: string } }>(
      '/attachments',
      {
        preParsing: async (request) => {
          const length = Number(request.headers['content-length'] ?? 0);
          app.uploadAttachment.assertSize(length);
        },
      },
      async (request, reply) => {
        const bytes = request.body as Buffer;
        const name = typeof request.query.name === 'string' ? request.query.name : 'file';
        const stored = await app.uploadAttachment.execute({
          bytes,
          declaredType: request.headers['content-type'] ?? null,
          name,
        });
        return reply.code(201).send(stored);
      },
    );

    http.get<{ Params: { threadId: string; attachmentId: string } }>(
      '/threads/:threadId/attachments/:attachmentId',
      async (request, reply) => {
        const file = await app.openAttachment.execute(
          request.params.threadId,
          request.params.attachmentId,
        );
        const isPdf = file.contentType === 'application/pdf';
        void reply
          .header('Content-Type', file.contentType)
          .header('Content-Length', file.sizeBytes)
          .header('X-Content-Type-Options', 'nosniff')
          // A PDF is a download, never rendered by the page (ADR-0032); an image gets no script rights either.
          .header(
            'Content-Security-Policy',
            "sandbox; default-src 'none'; style-src 'unsafe-inline'",
          )
          .header('Cache-Control', 'private, max-age=3600');
        if (isPdf) {
          void reply.header(
            'Content-Disposition',
            `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          );
        }
        return reply.send(createReadStream(file.path));
      },
    );
  };
}
