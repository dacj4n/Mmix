import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError, type ResolvedStream } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import {
  createMediaToken,
  MediaTokenError,
  verifyMediaToken,
  type MediaTokenPayload,
} from '@mmix/media-gateway';
import type { LocalLibraryService } from '@mmix/local-library';
import type { SecretBox } from '../crypto/secret-box.js';

type GrantInput = {
  sessionId: string;
  trackId: string;
  stream: ResolvedStream;
};

type LocalGrantInput = {
  sessionId: string;
  trackId: string;
  localFileId: string;
  mimeType?: string;
};

type StoredHeaders = Record<string, string>;

export class MediaGateway {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly secretBox: SecretBox,
    private readonly secret: string,
    private readonly localLibrary: LocalLibraryService,
  ) {}

  createGrant(input: GrantInput): string {
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
    const track = this.database.db
      .select()
      .from(schema.tracks)
      .where(eq(schema.tracks.id, input.trackId))
      .get();
    const bitrate = input.stream.bitrate;
    const estimatedBytes =
      bitrate && track?.durationMs
        ? Math.floor((bitrate > 10000 ? bitrate / 8 : bitrate * 125) * (track.durationMs / 1000))
        : 0;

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
        maxBytes: input.stream.contentLength ?? (estimatedBytes > 0 ? estimatedBytes : null),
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

  createLocalGrant(input: LocalGrantInput): string {
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    this.database.db
      .insert(schema.castGrants)
      .values({
        id,
        sessionId: input.sessionId,
        trackId: input.trackId,
        sourceType: 'local',
        upstreamUrl: null,
        upstreamHeaders: null,
        localFileId: input.localFileId,
        mimeType: input.mimeType ?? null,
        expiresAt,
        maxBytes: null,
        createdAt: now.toISOString(),
      })
      .run();

    return createMediaToken(
      {
        sessionId: input.sessionId,
        trackId: input.trackId,
        sourceType: 'local',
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

    if (payload.sourceType === 'local') {
      await this.handleLocalFile(payload, request, reply);
      return;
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

    let seekByteOffset = 0;
    const range = request.headers.range;
    if (range) {
      headers.Range = range;
    } else {
      const seekSeconds = readSeekSeconds(request);
      if (seekSeconds !== null) {
        const track = this.database.db
          .select()
          .from(schema.tracks)
          .where(eq(schema.tracks.id, payload.trackId))
          .get();

        if (track?.durationMs && track.durationMs > 0) {
          let contentLength = grant.maxBytes ?? 0;
          if (contentLength <= 0) {
            try {
              const probe = await fetch(upstreamUrl, {
                method: 'HEAD',
                headers,
                redirect: 'follow',
              });
              contentLength = Number(probe.headers.get('content-length') ?? 0);
            } catch {
              /* 上游不支持 HEAD 时保持从头播放 */
            }
          }

          if (contentLength > 0) {
            seekByteOffset = Math.floor(
              (contentLength * Math.min(seekSeconds * 1000, track.durationMs)) / track.durationMs,
            );
            headers.Range = `bytes=${Math.max(0, seekByteOffset)}-`;
          }
        }
      }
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

    const shouldSkipLocally = upstream.status === 200 && seekByteOffset > 0;
    if (shouldSkipLocally) {
      const total = Number(upstream.headers.get('content-length') ?? 0);
      if (total > 0) {
        if (seekByteOffset >= total) {
          reply.code(416);
          reply.header('content-range', `bytes */${total}`);
          reply.removeHeader('content-length');
          await reply.send();
          return;
        }
        reply.code(206);
        reply.header('accept-ranges', 'bytes');
        reply.header('content-range', `bytes ${seekByteOffset}-${total - 1}/${total}`);
        reply.header('content-length', String(total - seekByteOffset));
      }
    }

    if (request.method === 'HEAD' || !upstream.body) {
      await reply.send();
      return;
    }

    const stream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    if (shouldSkipLocally) {
      await reply.send(Readable.from(skipBytes(stream, seekByteOffset)));
      return;
    }
    await reply.send(stream);
  }

  private async handleLocalFile(
    payload: MediaTokenPayload,
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const grant = this.database.db
      .select()
      .from(schema.castGrants)
      .where(
        and(
          eq(schema.castGrants.sessionId, payload.sessionId),
          eq(schema.castGrants.trackId, payload.trackId),
          eq(schema.castGrants.sourceType, 'local'),
        ),
      )
      .orderBy(desc(schema.castGrants.createdAt))
      .get();

    if (!grant?.localFileId) {
      throw new AppError('MEDIA_UNREACHABLE', '本地媒体授权不存在', 404);
    }
    if (new Date(grant.expiresAt).getTime() <= Date.now()) {
      throw new AppError('MEDIA_UNREACHABLE', '本地媒体授权已过期', 410);
    }

    const record = this.localLibrary.getLocalFile(payload.trackId);
    if (!record || record.id !== grant.localFileId) {
      throw new AppError('LOCAL_FILE_MISSING', '本地文件不存在或已被移除', 404);
    }

    const filePath = await this.localLibrary.assertSafePath(record);
    const info = await stat(filePath);
    const range = request.headers.range;
    const mimeType = grant.mimeType?.includes('/') ? grant.mimeType : mimeTypeFromName(filePath);

    reply.header('accept-ranges', 'bytes');
    reply.type(mimeType);

    let start: number | null = null;
    let end = info.size - 1;

    if (range) {
      const match = range.match(/^bytes=(\d+)-(\d*)$/);
      if (!match) {
        throw new AppError('TRACK_UNPLAYABLE', '无效的 Range 请求', 400);
      }
      start = Math.min(Number(match[1] ?? 0), info.size - 1);
      end = match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
      if (start > end) {
        throw new AppError('TRACK_UNPLAYABLE', '无效的 Range 范围', 416);
      }
    } else {
      const seekSeconds = readSeekSeconds(request);
      if (seekSeconds !== null) {
        const track = this.database.db
          .select()
          .from(schema.tracks)
          .where(eq(schema.tracks.id, payload.trackId))
          .get();
        const durationMs = track?.durationMs ?? 0;
        if (durationMs > 0) {
          const offset = Math.floor(
            (info.size * Math.min(seekSeconds * 1000, durationMs)) / durationMs,
          );
          if (offset >= info.size) {
            reply.code(416);
            reply.header('content-range', `bytes */${info.size}`);
            reply.removeHeader('content-length');
            await reply.send();
            return;
          }
          start = Math.max(0, offset);
          end = info.size - 1;
        }
      }
    }

    if (start !== null) {
      reply.code(206);
      reply.header('content-range', `bytes ${start}-${end}/${info.size}`);
      reply.header('content-length', String(end - start + 1));
      if (request.method === 'HEAD') {
        await reply.send();
        return;
      }
      await reply.send(createReadStream(filePath, { start, end }));
      return;
    }

    reply.header('content-length', String(info.size));
    if (request.method === 'HEAD') {
      await reply.send();
      return;
    }
    await reply.send(createReadStream(filePath));
  }
}

function readSeekSeconds(request: FastifyRequest): number | null {
  const query = request.query as { seek?: unknown } | undefined;
  const seekSeconds = Number(query?.seek);
  return Number.isFinite(seekSeconds) && seekSeconds > 0 ? seekSeconds : null;
}

function mimeTypeFromName(path: string): string {
  const extension = basename(path).split('.').at(-1)?.toLowerCase();
  switch (extension) {
    case 'mp3':
      return 'audio/mpeg';
    case 'flac':
      return 'audio/flac';
    case 'wav':
      return 'audio/wav';
    case 'm4a':
    case 'aac':
      return 'audio/mp4';
    case 'ogg':
      return 'audio/ogg';
    case 'opus':
      return 'audio/ogg';
    default:
      return 'application/octet-stream';
  }
}

async function* skipBytes(stream: Readable, count: number): AsyncGenerator<Buffer> {
  let skipped = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    if (skipped >= count) {
      yield buffer;
      continue;
    }
    const remaining = count - skipped;
    if (buffer.length <= remaining) {
      skipped += buffer.length;
      continue;
    }
    skipped += remaining;
    yield buffer.subarray(remaining);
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
