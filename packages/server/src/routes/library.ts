import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '@mmix/core';
import type { LibraryService } from '../services/library-service.js';
import { readInt, readOptionalString, readString } from './helpers.js';

export function libraryRoutes(library: LibraryService): FastifyPluginAsync {
  return async (app) => {
    app.get('/search', async (request) => {
      const query = request.query as Record<string, unknown>;
      const keywords = readString(query.q ?? query.keywords, 'q');
      const offset = readInt(query.offset, 0, 0, 100_000);
      const limit = readInt(query.limit, 30, 1, 100);

      return library.search({
        query: keywords,
        type: 'song',
        offset,
        limit,
      });
    });

    app.get('/playlists', async () => ({ items: await library.getPlaylists() }));

    app.get('/playlists/:id', async (request) => {
      const { id } = request.params as { id?: string };
      if (!id) {
        throw new AppError('PROVIDER_UNAVAILABLE', '缺少歌单 ID', 400);
      }

      return library.getPlaylist(id);
    });

    app.get('/playlists/:id/tracks', async (request) => {
      const { id } = request.params as { id?: string };
      const query = request.query as Record<string, unknown>;
      if (!id) {
        throw new AppError('PROVIDER_UNAVAILABLE', '缺少歌单 ID', 400);
      }

      return library.getPlaylistTracks(id, {
        offset: readInt(query.offset, 0, 0, 100_000),
        limit: readInt(query.limit, 100, 1, 500),
      });
    });

    app.get('/favorites', async (request) => {
      const query = request.query as Record<string, unknown>;
      return library.getFavorites({
        offset: readInt(query.offset, 0, 0, 100_000),
        limit: readInt(query.limit, 100, 1, 500),
      });
    });

    app.post('/favorites', async (request) => {
      const body = request.body as { trackId?: unknown } | undefined;
      const trackId = readOptionalString(body?.trackId);
      if (!trackId) {
        throw new AppError('TRACK_UNPLAYABLE', '缺少 trackId', 400);
      }

      await library.addFavorite(trackId);
      return { ok: true };
    });

    app.delete('/favorites/:trackId', async (request) => {
      const { trackId } = request.params as { trackId?: string };
      if (!trackId) {
        throw new AppError('TRACK_UNPLAYABLE', '缺少 trackId', 400);
      }

      await library.removeFavorite(trackId);
      return { ok: true };
    });

    app.get('/tracks/:id', async (request) => {
      const { id } = request.params as { id?: string };
      if (!id) {
        throw new AppError('TRACK_UNPLAYABLE', '缺少歌曲 ID', 400);
      }

      return library.getTrack(id);
    });

    app.get('/tracks/:id/lyrics', async (request) => {
      const { id } = request.params as { id?: string };
      if (!id) {
        throw new AppError('TRACK_UNPLAYABLE', '缺少歌曲 ID', 400);
      }

      return library.getLyrics(id);
    });
  };
}
