import type { FastifyPluginAsync } from 'fastify';
import { AppError, type Track } from '@mmix/core';
import type { LibraryService } from '../services/library-service.js';
import type { PlaybackService } from '../services/playback-service.js';
import {
  readInt,
  readMode,
  readNumber,
  readOptionalString,
  readRevision,
  readString,
  readTarget,
} from './helpers.js';

export function playerRoutes(
  playback: PlaybackService,
  library: LibraryService,
): FastifyPluginAsync {
  return async (app) => {
    app.post('/player/play', async (request) => {
      const body = request.body as
        { trackId?: unknown; target?: unknown; mode?: unknown } | undefined;
      const trackId = readString(body?.trackId, 'trackId');
      const target = readTarget(body?.target);
      const mode = readMode(body?.mode);

      return playback.playTrack(trackId, target, mode);
    });

    app.post('/player/queue/play', async (request) => {
      const body = request.body as
        | {
            source?: {
              type?: unknown;
              id?: unknown;
              trackIds?: unknown;
              title?: unknown;
            };
            target?: unknown;
            startIndex?: unknown;
            mode?: unknown;
          }
        | undefined;
      const target = readTarget(body?.target);
      const startIndex = readInt(body?.startIndex, 0, 0, 2000);
      const mode = readMode(body?.mode);
      const source = body?.source;

      if (source?.type === 'netease-playlist') {
        const playlistId = readString(source.id, 'source.id');
        return playback.playPlaylist(playlistId, target, startIndex, mode);
      }

      if (source?.type === 'queue') {
        const queueId = readString(source.id, 'source.id');
        const detail = await playback.queueDetail(queueId);
        return playback.playTracks({
          tracks: detail.tracks,
          sourceType: 'queue',
          title: detail.title,
          target,
          startIndex,
          mode,
        });
      }

      if (
        (source?.type === 'tracks' || source?.type === 'search') &&
        Array.isArray(source.trackIds)
      ) {
        const tracks: Track[] = [];
        for (const id of source.trackIds) {
          if (typeof id === 'string') {
            tracks.push(await library.getTrack(id));
          }
        }

        if (tracks.length === 0) {
          throw new AppError('QUEUE_EMPTY', '播放队列为空', 409);
        }

        return playback.playTracks({
          tracks,
          sourceType: source.type,
          title: readOptionalString(source.title) ?? '播放队列',
          target,
          startIndex,
          mode,
        });
      }

      throw new AppError('TARGET_UNAVAILABLE', '不支持的队列来源', 400);
    });

    app.post('/player/target', async (request) => {
      const body = request.body as
        | {
            sessionId?: unknown;
            revision?: unknown;
            target?: unknown;
            positionMs?: unknown;
            volume?: unknown;
          }
        | undefined;
      return playback.switchTarget(
        readString(body?.sessionId, 'sessionId'),
        readRevision(body?.revision),
        readTarget(body?.target),
        readNumber(body?.positionMs, 0, 0, Number.MAX_SAFE_INTEGER),
        body?.volume === undefined ? undefined : readNumber(body.volume, 30, 0, 100),
      );
    });

    app.get('/player/status', async () => playback.status());

    app.get('/player/queue', async (request) => {
      const query = request.query as Record<string, unknown>;
      const sessionId = readOptionalString(query.sessionId);

      if (sessionId) {
        return { queue: await playback.queue(sessionId) };
      }

      const status = await playback.status();
      if (!status.session?.queueId) {
        throw new AppError('QUEUE_EMPTY', '当前没有播放队列', 404);
      }

      return { queue: await playback.queue(status.session.id) };
    });

    app.post('/player/pause', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return {
        session: playback.pause(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        ),
      };
    });

    app.post('/player/resume', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return {
        session: playback.resume(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        ),
      };
    });

    app.post('/player/stop', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return {
        session: playback.stop(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        ),
      };
    });

    app.post('/player/seek', async (request) => {
      const body = request.body as
        { sessionId?: unknown; revision?: unknown; positionMs?: unknown } | undefined;

      return {
        session: await playback.seek(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
          readInt(body?.positionMs, 0, 0, 86_400_000),
        ),
      };
    });

    app.get('/player/device-status', async (request) => {
      const query = request.query as Record<string, unknown>;
      return playback.syncDeviceStatus(readString(query.sessionId, 'sessionId'));
    });

    app.post('/player/volume', async (request) => {
      const body = request.body as
        { sessionId?: unknown; revision?: unknown; volume?: unknown } | undefined;

      return {
        session: playback.setVolume(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
          readInt(body?.volume, 60, 0, 100),
        ),
      };
    });

    app.post('/player/mode', async (request) => {
      const body = request.body as
        { sessionId?: unknown; revision?: unknown; mode?: unknown } | undefined;

      return {
        session: playback.setMode(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
          readMode(body?.mode),
        ),
      };
    });

    app.post('/player/speed', async (request) => {
      const body = request.body as
        { sessionId?: unknown; revision?: unknown; speed?: unknown } | undefined;

      return {
        session: playback.setSpeed(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
          readNumber(body?.speed, 1, 0.75, 2),
        ),
      };
    });

    app.post('/player/next', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return (
        (await playback.next(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        )) ?? { session: null }
      );
    });

    app.post('/player/previous', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return (
        (await playback.previous(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        )) ?? { session: null }
      );
    });

    app.post('/player/ended', async (request) => {
      const body = request.body as { sessionId?: unknown; revision?: unknown } | undefined;
      return (
        (await playback.ended(
          readString(body?.sessionId, 'sessionId'),
          readRevision(body?.revision),
        )) ?? { session: null }
      );
    });

    app.post('/player/progress', async (request) => {
      const body = request.body as
        { sessionId?: unknown; revision?: unknown; positionMs?: unknown } | undefined;

      playback.progress(
        readString(body?.sessionId, 'sessionId'),
        readRevision(body?.revision),
        readInt(body?.positionMs, 0, 0, 86_400_000),
      );

      return { ok: true };
    });
  };
}
