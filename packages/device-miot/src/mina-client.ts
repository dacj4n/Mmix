import { DEFAULT_MUSIC_AUDIO_ID, MI_MINA_BASE, MUSIC_CP_ID, userAgent } from './constants.js';
import { randomRequestId } from './crypto.js';
import { fetchText } from './http.js';
import type { MiotCredentials, MinaDeviceRaw, MinaStatusInfo } from './types.js';

type MinaListResponse = {
  code?: number;
  data?: { devices?: MinaDeviceRaw[] } | MinaDeviceRaw[];
};

type UbusResponse = {
  code?: number;
  data?: {
    code?: number;
    info?: string | MinaStatusInfo;
  };
};

export class MinaClient {
  lastUbusResponse: unknown = null;

  constructor(private readonly credentials: MiotCredentials) {}

  private get token() {
    const token = this.credentials.services.micoapi;
    if (!token || Date.parse(token.expiresAt) <= Date.now()) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
    return token;
  }

  private headers(): Record<string, string> {
    return {
      'User-Agent': userAgent(this.credentials.deviceId),
      Cookie: `userId=${this.credentials.userId}; serviceToken=${this.token.serviceToken}; channel=MI_APP_STORE`,
    };
  }

  async listDevices(): Promise<MinaDeviceRaw[]> {
    const url = new URL('/admin/v2/device_list', MI_MINA_BASE);
    url.searchParams.set('master', '1');
    const response = await fetchText(url.toString(), { headers: this.headers() });
    if (response.status === 401) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
    if (!response.ok) {
      throw new Error(`MINA_HTTP_${response.status}`);
    }

    const data = (await response.json()) as MinaListResponse;
    if (data.code !== 0) {
      throw new Error('MINA_DEVICE_LIST_FAILED');
    }

    const devices = Array.isArray(data.data) ? data.data : data.data?.devices;
    return devices ?? [];
  }

  async getDeviceInfo(deviceId: string): Promise<MinaDeviceRaw | null> {
    const devices = await this.listDevices();
    return devices.find((device) => device.deviceID === deviceId) ?? null;
  }

  async ubus<T = Record<string, unknown>>(
    deviceId: string,
    method: string,
    path: string,
    message: Record<string, unknown>,
  ): Promise<T> {
    const body = new URLSearchParams({
      deviceId,
      method,
      path,
      message: JSON.stringify(message),
      requestId: randomRequestId(),
    });

    const response = await fetchText(`${MI_MINA_BASE}/remote/ubus`, {
      method: 'POST',
      headers: {
        ...this.headers(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (response.status === 401) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
    if (!response.ok) {
      throw new Error(`MINA_HTTP_${response.status}`);
    }

    const data = (await response.json()) as UbusResponse;
    if (data.code !== 0 || (data.data?.code !== undefined && data.data.code !== 0)) {
      throw new Error(`MINA_UBUS_FAILED_${data.data?.code ?? data.code ?? 'unknown'}`);
    }
    this.lastUbusResponse = { method, path, message, response: data };
    return data.data as T;
  }

  async getStatus(deviceId: string): Promise<MinaStatusInfo> {
    const data = await this.ubus(deviceId, 'player_get_play_status', 'mediaplayer', {});
    const info = data.info;
    if (!info) {
      return {};
    }
    if (typeof info === 'string') {
      try {
        return JSON.parse(info) as MinaStatusInfo;
      } catch {
        return {};
      }
    }
    return info;
  }

  async stop(deviceId: string): Promise<void> {
    await this.operation(deviceId, 'pause');
    await new Promise((resolve) => setTimeout(resolve, 250));
    await this.operation(deviceId, 'stop');

    try {
      await this.ubus(deviceId, 'player_stop', 'mediaplayer', { media: 'app_ios' });
    } catch {
      /* 部分型号不支持 player_stop，pause + operation(stop) 已足够 */
    }
  }

  async playUrl(deviceId: string, url: string): Promise<void> {
    await this.stop(deviceId);
    await this.ubus(deviceId, 'player_play_url', 'mediaplayer', {
      url,
      type: 2,
      media: 'app_ios',
    });
  }

  async playMusicUrl(
    deviceId: string,
    url: string,
    title?: string,
    artist?: string,
  ): Promise<void> {
    await this.stop(deviceId);
    const audioId = DEFAULT_MUSIC_AUDIO_ID;
    const music = {
      payload: {
        audio_type: '',
        audio_items: [
          {
            item_id: {
              audio_id: audioId,
              cp: {
                album_id: '-1',
                episode_index: 0,
                id: MUSIC_CP_ID,
                name: 'xiaowei',
              },
            },
            stream: { url },
            ...(title ? { title } : {}),
            ...(artist ? { artist } : {}),
          },
        ],
        list_params: {
          listId: '-1',
          loadmore_offset: 0,
          origin: 'xiaowei',
          type: 'MUSIC',
        },
      },
      play_behavior: 'REPLACE_ALL',
    };

    await this.ubus(deviceId, 'player_play_music', 'mediaplayer', {
      startaudioid: audioId,
      music: JSON.stringify(music),
    });
  }

  async operation(deviceId: string, action: 'play' | 'pause' | 'stop'): Promise<void> {
    await this.ubus(deviceId, 'player_play_operation', 'mediaplayer', {
      action,
      media: 'app_ios',
    });
  }

  async setVolume(deviceId: string, volume: number): Promise<void> {
    const value = Math.min(100, Math.max(0, Math.round(volume)));
    await this.ubus(deviceId, 'player_set_volume', 'mediaplayer', {
      volume: value,
      media: 'app_ios',
    });
  }
}
