import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { schema } from '@mmix/database';
import type { CoreServer } from './app.js';
import { buildServer } from './app.js';
import type { CoreConfig } from './config.js';

const config: CoreConfig = {
  host: '127.0.0.1',
  port: 0,
  token: 'test-token-at-least-16-characters',
  masterKey: 'test-master-key-at-least-16-characters',
  mediaSecret: 'test-media-secret-at-least-16',
  mediaHost: '127.0.0.1',
  mediaPort: 0,
  dbPath: ':memory:',
  dataDir: process.cwd(),
  musicDir: process.cwd(),
  allowedOrigins: ['http://localhost:5173'],
  version: '0.1.0-test',
};

let server: CoreServer | undefined;

afterEach(async () => {
  await server?.app.close();
  server = undefined;
});

describe('core service', () => {
  it('returns health status', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'GET',
      url: '/api/v1/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'mmix-core',
      database: 'ok',
      version: '0.1.0-test',
    });
  });

  it('allows the local renderer origin for health requests', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/health',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('returns device and media gateway status', async () => {
    server = await buildServer(config);
    const headers = { authorization: `Bearer ${config.token}` };

    const devices = await server.app.inject({
      method: 'GET',
      url: '/api/v1/devices',
      headers,
    });
    expect(devices.statusCode).toBe(200);
    expect(devices.json()).toEqual({ devices: [] });

    const media = await server.app.inject({
      method: 'GET',
      url: '/api/v1/media/config',
      headers,
    });
    expect(media.statusCode).toBe(200);
    expect(media.json()).toMatchObject({
      host: '127.0.0.1',
      port: 12860,
      baseUrl: 'http://127.0.0.1:12860',
    });
  });

  it('plays a local track without a NetEase account', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mmix-local-play-'));
    const filePath = join(dir, 'song.mp3');
    writeFileSync(filePath, Buffer.from('ID3'));

    try {
      server = await buildServer(config);
      const now = new Date().toISOString();
      const rootId = 'test-root';
      const trackId = 'test-local-track';

      server.database.db
        .insert(schema.localScanRoots)
        .values({
          id: rootId,
          path: dir,
          isDefault: 0,
          enabled: 1,
          scanStatus: 'done',
          lastScanAt: now,
          errorMessage: null,
          createdAt: now,
        })
        .run();
      server.database.db
        .insert(schema.tracks)
        .values({
          id: trackId,
          provider: 'local',
          providerTrackId: trackId,
          title: '本地测试歌曲',
          artistsJson: JSON.stringify(['本地歌手']),
          album: null,
          durationMs: 1000,
          coverUrl: null,
          playable: 1,
          rawJson: null,
          updatedAt: now,
          createdAt: now,
        })
        .run();
      server.database.db
        .insert(schema.localFiles)
        .values({
          id: 'test-local-file',
          trackId,
          rootId,
          relativePath: 'song.mp3',
          absolutePath: filePath,
          fileName: 'song.mp3',
          extension: 'mp3',
          sizeBytes: 3,
          mtimeMs: Date.now(),
          format: 'MP3',
          bitrate: null,
          sampleRate: null,
          channels: null,
          coverCachePath: null,
          missing: 0,
          lastSeenAt: now,
          createdAt: now,
        })
        .run();

      const response = await server.app.inject({
        method: 'POST',
        url: '/api/v1/player/queue/play',
        headers: { authorization: `Bearer ${config.token}` },
        payload: {
          source: { type: 'tracks', trackIds: [trackId], title: '本地测试' },
          target: { type: 'local' },
          startIndex: 0,
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        session: { targetType: 'local' },
        track: { id: trackId, provider: 'local' },
      });

      const mediaPath = (response.json() as { mediaPath: string }).mediaPath;
      const seekResponse = await server.app.inject({
        method: 'GET',
        url: `${mediaPath}?seek=0.5`,
      });
      expect(seekResponse.statusCode).toBe(206);
      expect(seekResponse.headers['content-type']).toMatch(/^audio\/mpeg/);
      expect(seekResponse.headers['content-range']).toBe('bytes 1-2/3');
      expect(seekResponse.headers['content-length']).toBe('2');
      expect(seekResponse.body).toBe('D3');

      const rangeResponse = await server.app.inject({
        method: 'GET',
        url: mediaPath,
        headers: { range: 'bytes=0-0' },
      });
      expect(rangeResponse.statusCode).toBe(206);
      expect(rangeResponse.body).toBe('I');

      const outOfRange = await server.app.inject({
        method: 'GET',
        url: `${mediaPath}?seek=5`,
      });
      expect(outOfRange.statusCode).toBe(416);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts long media tokens and rejects invalid signatures', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'GET',
      url: `/media/${'a'.repeat(240)}`,
    });

    expect(response.statusCode).toBe(403);
  });
});
