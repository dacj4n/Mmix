import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, type ResolvedStream } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { createMediaToken, MediaTokenError, verifyMediaToken } from '@mmix/media-gateway';
import type { SecretBox } from '../crypto/secret-box.js';

type GrantInput = {
  sessionId: string;
  trackId: string;
  stream: ResolvedStream;
};

type StoredHeaders = Record<string, string>;

export class MediaGateway {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly secretBox: SecretBox,
    private readonly secret: string,
  ) {}

  createGrant(input: GrantInput): string {
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    this.database.db
      .insert(schema.castGrants)
      .values({
        id,
        sessionId: input.sessionId,
        trackId: input.trackId,
        sourceType: 'upstream',
        upstreamUrl: this.secretBox.encryptString(input.stream.url),
        upstreamHeaders: this.secretBox.encryptJson(input.stream.headers ?? {}),
        localFileId: null,
        mimeType: input.stream.mimeType ?? null,
        expiresAt: expiresAt.toISOString(),
        maxBytes: null,
        createdAt: now.toISOString(),
      })
      .run();

    return createMediaToken(
      {
        sessionId: input.sessionId,
        trackId: input.trackId,
        sourceType: 'upstream',
      },
      this.secret,
    );
  }

  async handle(token: string, request: FastifyRequest, reply: FastifyReply): Promise<void> {
    let payload;
    try {
      payload = verifyMediaToken(token, this.secret);
    } catch (error) {
      if (error instanceof MediaTokenError) {
        throw new AppError('UNAUTHORIZED', '媒体地址无效或已过期', 403);
      }
      throw error;
    }

    const grant = this.database.db
      .select()
      .from(schema.castGrants)
      .where(
        and(
          eq(schema.castGrants.sessionId, payload.sessionId),
          eq(schema.castGrants.trackId, payload.trackId),
          eq(schema.castGrants.sourceType, 'upstream'),
        ),
      )
      .orderBy(desc(schema.castGrants.createdAt))
      .get();

    if (!grant || !grant.upstreamUrl) {
      throw new AppError('MEDIA_UNREACHABLE', '媒体授权不存在', 404);
    }

    if (new Date(grant.expiresAt).getTime() <= Date.now()) {
      throw new AppError('MEDIA_UNREACHABLE', '媒体授权已过期', 410);
    }

    const upstreamUrl = this.secretBox.decryptString(grant.upstreamUrl);
    if (!isHttpUrl(upstreamUrl) || isBlockedHostname(new URL(upstreamUrl).hostname)) {
      throw new AppError('MEDIA_UNREACHABLE', '媒体地址不受支持', 403);
    }

    const storedHeaders = grant.upstreamHeaders
      ? this.secretBox.decryptJson<StoredHeaders>(grant.upstreamHeaders)
      : {};
    const headers: Record<string, string> = { ...storedHeaders };

    const range = request.headers.range;
    if (range) {
      headers.Range = range;
    }

    const ifRange = request.headers['if-range'];
    if (typeof ifRange === 'string') {
      headers['If-Range'] = ifRange;
    }

    let upstream: Response;
    try {
      upstream = await fetch(upstreamUrl, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        redirect: 'follow',
      });
    } catch {
      throw new AppError('MEDIA_UNREACHABLE', '无法连接媒体源', 502);
    }

    reply.status(upstream.status);
    copyHeader(upstream, reply, 'content-type');
    copyHeader(upstream, reply, 'content-length');
    copyHeader(upstream, reply, 'content-range');
    copyHeader(upstream, reply, 'accept-ranges');
    copyHeader(upstream, reply, 'cache-control');
    copyHeader(upstream, reply, 'etag');
    copyHeader(upstream, reply, 'last-modified');

    if (request.method === 'HEAD' || !upstream.body) {
      await reply.send();
      return;
    }

    await reply.send(Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]));
  }
}

function copyHeader(response: Response, reply: FastifyReply, name: string): void {
  const value = response.headers.get(name);
  if (value) {
    reply.header(name, value);
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('10.') ||
    normalized.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(normalized) ||
    normalized.startsWith('169.254.')
  );
}
