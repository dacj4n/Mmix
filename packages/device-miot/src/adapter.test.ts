import { afterEach, describe, expect, it, vi } from 'vitest';
import { MiotDeviceAdapter } from './adapter.js';
import type { MinaClient } from './mina-client.js';
import type { MiotCredentials } from './types.js';

const credentials: MiotCredentials = {
  userId: 'user-1',
  deviceId: 'phone-1',
  services: {
    micoapi: {
      userId: 'user-1',
      serviceToken: 'token',
      ssecurity: 'secret',
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
  },
};

afterEach(() => {
  vi.useRealTimers();
});

describe('MiotDeviceAdapter', () => {
  it('falls back to player_play_url when player_play_music fails', async () => {
    vi.useFakeTimers();
    const client = {
      playMusicUrl: vi.fn(async () => {
        throw new Error('MINA_UBUS_FAILED_-1');
      }),
      playUrl: vi.fn(async () => undefined),
      getStatus: vi.fn(async () => ({ status: 1 })),
      setVolume: vi.fn(async () => undefined),
    };
    const adapter = new MiotDeviceAdapter(
      credentials,
      client as unknown as MinaClient,
      new Map([['speaker-1', 'LX06']]),
    );

    const promise = adapter.play('speaker-1', {
      deviceId: 'speaker-1',
      url: 'http://192.168.1.2:12860/media/token',
      title: '歌曲',
      artist: '歌手',
      durationMs: 180_000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(promise).resolves.toBeUndefined();

    expect(client.playMusicUrl).toHaveBeenCalledTimes(1);
    expect(client.playUrl).toHaveBeenCalledTimes(1);
    expect(client.setVolume).toHaveBeenCalledWith('speaker-1', 30);
  });

  it('seeks on the device after casting instead of encoding seek in the URL', async () => {
    vi.useFakeTimers();
    const client = {
      playUrl: vi.fn(async () => undefined),
      playMusicUrl: vi.fn(async () => undefined),
      seek: vi.fn(async () => undefined),
      getStatus: vi.fn(async () => ({ status: 1 })),
      setVolume: vi.fn(async () => undefined),
    };
    const adapter = new MiotDeviceAdapter(credentials, client as unknown as MinaClient);

    const promise = adapter.play('speaker-1', {
      deviceId: 'speaker-1',
      url: 'http://192.168.1.2:12860/media/token',
      durationMs: 180_000,
      positionMs: 60_000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(promise).resolves.toBeUndefined();

    expect(client.playUrl).toHaveBeenCalledWith(
      'speaker-1',
      'http://192.168.1.2:12860/media/token',
    );
    expect(client.seek).toHaveBeenCalledWith('speaker-1', 60_000);
  });

  it('reports both failures when neither player works', async () => {
    const client = {
      playUrl: vi.fn(async () => {
        throw new Error('MINA_UBUS_FAILED_-1');
      }),
      playMusicUrl: vi.fn(async () => {
        throw new Error('MINA_HTTP_502');
      }),
      getStatus: vi.fn(async () => ({ status: 0 })),
      setVolume: vi.fn(async () => undefined),
    };
    const adapter = new MiotDeviceAdapter(credentials, client as unknown as MinaClient);

    await expect(
      adapter.play('speaker-1', {
        deviceId: 'speaker-1',
        url: 'http://192.168.1.2:12860/media/token',
      }),
    ).rejects.toThrow('CAST_FAILED: MINA_UBUS_FAILED_-1 / MINA_HTTP_502');
  });
});
