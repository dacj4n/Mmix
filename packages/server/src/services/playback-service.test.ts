import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppError, type Track } from '@mmix/core';
import { openDatabase, runMigrations, schema, type DatabaseHandle } from '@mmix/database';
import { PlaybackService, computeNextIndex } from './playback-service.js';

const databases: DatabaseHandle[] = [];

afterEach(() => {
  while (databases.length > 0) {
    databases.pop()?.close();
  }
});

const track: Track = {
  id: 'track-1',
  provider: 'netease',
  providerTrackId: 'remote-1',
  title: '测试歌曲',
  artists: ['测试歌手'],
  durationMs: 180_000,
};

function createDevicePlayback(devices: Record<string, unknown>) {
  const database = openDatabase(':memory:');
  runMigrations(database);
  databases.push(database);

  const now = new Date().toISOString();
  database.db
    .insert(schema.providerAccounts)
    .values({
      id: 'account-1',
      provider: 'miot',
      providerUserId: 'xm-1',
      displayName: '小米账号',
      encryptedPayload: Buffer.from(''),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    .run();
  database.db
    .insert(schema.devices)
    .values({
      id: 'device-1',
      accountId: 'account-1',
      providerDeviceId: 'speaker-1',
      name: '小爱音箱',
      model: 'LX06',
      online: 1,
      capabilitiesJson: '{}',
      createdAt: now,
    })
    .run();
  database.db
    .insert(schema.tracks)
    .values({
      id: track.id,
      provider: track.provider,
      providerTrackId: track.providerTrackId,
      title: track.title,
      artistsJson: JSON.stringify(track.artists),
      durationMs: track.durationMs ?? null,
      playable: 1,
      updatedAt: now,
    })
    .run();
  database.db
    .insert(schema.playbackSessions)
    .values({
      id: 'session-1',
      revision: 3,
      targetType: 'device',
      deviceId: 'device-1',
      trackId: track.id,
      state: 'playing',
      positionMs: 1000,
      durationMs: 180_000,
      volume: 30,
      mode: 'order',
      speed: 1,
      castGrantId: 'grant-1',
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const library = { getTrack: vi.fn(async () => track) };
  const service = new PlaybackService(
    database,
    {} as never,
    {} as never,
    library as never,
    {} as never,
    devices as never,
    {} as never,
  );

  return { database, service, library };
}

describe('computeNextIndex', () => {
  it('advances in order mode and stops at the end', () => {
    expect(computeNextIndex(0, 3, 'order', 'next')).toBe(1);
    expect(computeNextIndex(2, 3, 'order', 'next')).toBeNull();
  });

  it('wraps in loop mode', () => {
    expect(computeNextIndex(2, 3, 'loop', 'next')).toBe(0);
    expect(computeNextIndex(0, 3, 'loop', 'previous')).toBe(2);
  });

  it('keeps the same index in single mode when ended', () => {
    expect(computeNextIndex(1, 3, 'single', 'ended')).toBe(1);
  });

  it('returns a valid index in random mode', () => {
    const next = computeNextIndex(1, 3, 'random', 'ended');
    expect(next).not.toBeNull();
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).toBeLessThan(3);
  });

  it('handles an empty queue', () => {
    expect(computeNextIndex(0, 0, 'order', 'next')).toBeNull();
  });
});

describe('PlaybackService.seek', () => {
  it('uses the device seek command with optimistic revision', async () => {
    const command = vi.fn(async () => undefined);
    const { database, service } = createDevicePlayback({ command });

    const session = await service.seek('session-1', 3, 60_000);

    expect(command).toHaveBeenCalledWith('device-1', 'seek', 60_000);
    expect(session).toMatchObject({
      positionMs: 60_000,
      revision: 4,
    });
    expect(database.db.select().from(schema.playbackSessions).get()).toMatchObject({
      positionMs: 60_000,
      revision: 4,
    });
  });

  it('falls back to re-casting when the device seek command fails', async () => {
    const command = vi.fn(async () => {
      throw new Error('MINA_UBUS_FAILED_-1');
    });
    const playTrack = vi.fn(async () => undefined);
    const { service, library } = createDevicePlayback({
      command,
      playTrack,
      mediaConfig: () => ({ baseUrl: 'http://192.168.1.2:12860' }),
    });

    const session = await service.seek('session-1', 3, 30_000);

    expect(command).toHaveBeenCalledWith('device-1', 'seek', 30_000);
    expect(playTrack).toHaveBeenCalledTimes(1);
    expect(playTrack).toHaveBeenCalledWith(
      'device-1',
      expect.objectContaining({
        url: 'http://192.168.1.2:12860/media/grant-1',
        positionMs: 30_000,
      }),
    );
    expect(library.getTrack).toHaveBeenCalledWith('track-1');
    expect(session).toMatchObject({ positionMs: 30_000, revision: 4 });
  });

  it('records SEEK_FAILED and restores the device position when both paths fail', async () => {
    const command = vi.fn(async () => {
      throw new Error('MINA_UBUS_FAILED_-1');
    });
    const playTrack = vi.fn(async () => {
      throw new Error('CAST_FAILED');
    });
    const status = vi.fn(async () => ({
      deviceId: 'speaker-1',
      online: true,
      state: 'paused' as const,
      positionMs: 5000,
      durationMs: 180_000,
    }));
    const { database, service } = createDevicePlayback({
      command,
      playTrack,
      status,
      mediaConfig: () => ({ baseUrl: 'http://192.168.1.2:12860' }),
    });

    await expect(service.seek('session-1', 3, 60_000)).rejects.toMatchObject({
      code: 'SEEK_FAILED',
      statusCode: 502,
    });
    expect(database.db.select().from(schema.playbackSessions).get()).toMatchObject({
      positionMs: 5000,
      revision: 3,
      state: 'paused',
      errorCode: 'SEEK_FAILED',
    });
  });

  it('surfaces a mapped SEEK_FAILED error', async () => {
    const command = vi.fn(async () => {
      throw new Error('offline');
    });
    const playTrack = vi.fn(async () => {
      throw new Error('offline');
    });
    const status = vi.fn(async () => {
      throw new Error('offline');
    });
    const { service } = createDevicePlayback({
      command,
      playTrack,
      status,
      mediaConfig: () => ({ baseUrl: 'http://192.168.1.2:12860' }),
    });

    await expect(service.seek('session-1', 3, 60_000)).rejects.toBeInstanceOf(AppError);
    const row = databases.at(-1)?.db.select().from(schema.playbackSessions).get();
    expect(row).toMatchObject({ positionMs: 1000, revision: 3, errorCode: 'SEEK_FAILED' });
  });
});

describe('PlaybackService.syncDeviceStatus', () => {
  it('merges the device position without bumping the revision', async () => {
    const status = vi.fn(async () => ({
      deviceId: 'speaker-1',
      online: true,
      state: 'playing' as const,
      positionMs: 8000,
      durationMs: 180_000,
      audioId: 'audio-1',
      volume: 40,
    }));
    const { database, service } = createDevicePlayback({ status });

    const result = await service.syncDeviceStatus('session-1');

    expect(result.session).toMatchObject({ positionMs: 8000, revision: 3 });
    expect(result.device).toMatchObject({ state: 'playing', positionMs: 8000 });
    expect(database.db.select().from(schema.playbackSessions).get()).toMatchObject({
      positionMs: 8000,
      revision: 3,
    });
  });

  it('treats device errors as failures', async () => {
    const status = vi.fn(async () => ({
      deviceId: 'speaker-1',
      online: false,
      state: 'error' as const,
      errorMessage: 'timeout',
    }));
    const { database, service } = createDevicePlayback({ status });

    const result = await service.syncDeviceStatus('session-1');

    expect(result.device?.state).toBe('error');
    expect(database.db.select().from(schema.playbackSessions).get()).toMatchObject({
      state: 'playing',
    });
  });
});
