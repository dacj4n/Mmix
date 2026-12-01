import type { FastifyPluginAsync } from 'fastify';
import type { LocalLibraryService } from '@mmix/local-library';
import { readInt, readOptionalString, readString } from './helpers.js';

export function localRoutes(local: LocalLibraryService): FastifyPluginAsync {
  return async (app) => {
    app.get('/local/folders', async () => ({ folders: local.listRoots() }));

    app.post('/local/folders', async (request) => {
      const body = request.body as { path?: unknown; isDefault?: unknown } | undefined;
      return local.addRoot(readString(body?.path, 'path'), body?.isDefault === true);
    });

    app.delete('/local/folders/:id', async (request) => {
      const { id } = request.params as { id: string };
      local.removeRoot(id);
      return { ok: true };
    });

    app.post('/local/scan', async () => local.scanAll());

    app.get('/local/scan/status', async () => local.scanStatus());

    app.get('/local/tracks', async (request) => {
      const query = request.query as Record<string, unknown> | undefined;
      const search = readOptionalString(query?.query);
      const limit = readInt(query?.limit, 2000, 1, 2000);
      return { tracks: local.listTracks(search, limit) };
    });

    app.get('/local/playlists', async () => ({ playlists: local.playlists() }));
  };
}
