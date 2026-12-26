import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MiotCredentials } from './types.js';
import { MinaClient } from './mina-client.js';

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

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function okResponse(): Response {
  return jsonResponse({ code: 0, data: { code: 0, info: '' } });
}

function readCall(call: unknown[]): {
  url: string;
  body: URLSearchParams;
  message: Record<string, unknown>;
} {
  const [url, init] = call as [string, RequestInit];
  const body = new URLSearchParams(String(init.body ?? ''));
  return {
    url,
    body,
    message: JSON.parse(body.get('message') ?? '{}') as Record<string, unknown>,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MinaClient', () => {
  it('sends seek with player_set_positon and app_android', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await client.seek('speaker-1', 61_234.6);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = readCall(fetchMock.mock.calls[0] as unknown[]);
    expect(call.url).toContain('/remote/ubus');
    expect(call.body.get('deviceId')).toBe('speaker-1');
    expect(call.body.get('path')).toBe('mediaplayer');
    expect(call.body.get('method')).toBe('player_set_positon');
    expect(call.message).toEqual({ position: 61_235, media: 'app_android' });
    expect(call.body.get('requestId')).toMatch(/^app_android_/);
  });

  it('falls back to app_ios when ubus rejects app_android', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { code: -1 } }))
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await client.operation('speaker-1', 'pause');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = readCall(fetchMock.mock.calls[0] as unknown[]);
    const second = readCall(fetchMock.mock.calls[1] as unknown[]);
    expect(first.body.get('method')).toBe('player_play_operation');
    expect(first.message).toEqual({ action: 'pause', media: 'app_android' });
    expect(second.message).toEqual({ action: 'pause', media: 'app_ios' });
  });

  it('does not retry on network errors', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await expect(client.setVolume('speaker-1', 40)).rejects.toThrow('MINA_HTTP_502');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends player_play_music with the PlaylistMessage shape', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await client.playMusicUrl(
      'speaker-1',
      'http://192.168.1.2:12860/media/token',
      '歌曲',
      '歌手',
      123_000,
    );

    const musicCall = fetchMock.mock.calls
      .map((call) => readCall(call as unknown[]))
      .find((call) => call.body.get('method') === 'player_play_music');

    expect(musicCall).toBeDefined();
    if (!musicCall) {
      return;
    }

    expect(musicCall.message.media).toBe('app_android');
    expect(musicCall.message.startOffset).toBe(0);
    expect(musicCall.message.loadMoreOffset).toBe(1);
    expect(musicCall.message.dialog_id).toMatch(/^app_android_/);
    expect(musicCall.message.startaudioid).toBe('1732418460076477549');

    const music = JSON.parse(String(musicCall.message.music)) as {
      payload: {
        audio_type: string;
        needs_loadmore: boolean;
        play_behavior: string;
        audio_items: Array<{
          offset: number;
          stream: Record<string, unknown>;
          title?: string;
          artist?: string;
        }>;
        list_params: Record<string, unknown>;
      };
    };
    expect(music.payload.audio_type).toBe('MUSIC');
    expect(music.payload.needs_loadmore).toBe(false);
    expect(music.payload.play_behavior).toBe('REPLACE_ALL');
    expect(music.payload.list_params.type).toBe('SONGBOOK');
    const item = music.payload.audio_items[0];
    expect(item?.offset).toBe(0);
    expect(item?.title).toBe('歌曲');
    expect(item?.artist).toBe('歌手');
    expect(item?.stream).toEqual({
      url: 'http://192.168.1.2:12860/media/token',
      authentication: false,
      redirect: false,
      duration_in_ms: 123_000,
      offset_in_ms: 0,
    });
  });

  it('does not treat the locally stored expiresAt as an auth failure', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient({
      ...credentials,
      services: {
        micoapi: {
          ...credentials.services.micoapi!,
          expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    });

    await client.setVolume('speaker-1', 10);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = readCall(fetchMock.mock.calls[0] as unknown[]);
    expect(call.body.get('method')).toBe('player_set_volume');
  });

  it('throws MI_ACCOUNT_EXPIRED on HTTP 401 responses', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await expect(client.setVolume('speaker-1', 10)).rejects.toThrow('MI_ACCOUNT_EXPIRED');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws MI_ACCOUNT_EXPIRED when ubus reports an auth error', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ code: 401, message: 'invalid serviceToken' }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await expect(client.seek('speaker-1', 1000)).rejects.toThrow('MI_ACCOUNT_EXPIRED');
  });

  it('sends player_set_loop with the device loop value', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const client = new MinaClient(credentials);

    await client.setLoop('speaker-1', 3);

    const call = readCall(fetchMock.mock.calls[0] as unknown[]);
    expect(call.body.get('method')).toBe('player_set_loop');
    expect(call.message).toEqual({ type: 3, media: 'app_android' });
  });
});
