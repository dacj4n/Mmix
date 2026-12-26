import {
  APP_MEDIA,
  DEFAULT_MUSIC_AUDIO_ID,
  LEGACY_APP_MEDIA,
  MI_MINA_BASE,
  MUSIC_CP_ID,
  PLAYER_UBUS_PATH,
  userAgent,
} from './constants.js';
import { randomDialogId, randomRequestId } from './crypto.js';
import { fetchText } from './http.js';
import type { MiotCredentials, MinaDeviceRaw, MinaStatusInfo } from './types.js';

type MinaListResponse = {
  code?: number;
  data?: { devices?: MinaDeviceRaw[] } | MinaDeviceRaw[];
};

type UbusResponse = {
  code?: number;
  message?: string;
  data?: {
    code?: number;
    message?: string;
    info?: string | MinaStatusInfo;
  };
};

type MediaMessageBuilder = (media: string) => Record<string, unknown>;

const AUTH_FAILURE_PATTERN =
  /servicetoken|invalid token|token expired|unauthorized|not login|login expired|登录.*(失效|过期)|未登录/i;

function looksLikeAuthFailure(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') {
    return false;
  }
  const value = payload as { code?: unknown; message?: unknown; msg?: unknown };
  if (Number(value.code) === 401) {
    return true;
  }
  const text = [value.message, value.msg]
    .filter((item): item is string => typeof item === 'string')
    .join(' ');
  return AUTH_FAILURE_PATTERN.test(text);
}

export class MinaClient {
  lastUbusResponse: unknown = null;

  constructor(private readonly credentials: MiotCredentials) {}

  private get token() {
    const token = this.credentials.services.micoapi;
    if (!token?.serviceToken) {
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

    const data = (await response.json()) as MinaListResponse & { message?: string };
    if (looksLikeAuthFailure(data)) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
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
    if (looksLikeAuthFailure(data) || data.data?.code === 401) {
      throw new Error('MI_ACCOUNT_EXPIRED');
    }
    if (data.code !== 0 || (data.data?.code !== undefined && data.data.code !== 0)) {
      this.lastUbusResponse = { method, path, message, ok: false, response: data };
      throw new Error(`MINA_UBUS_FAILED_${data.data?.code ?? data.code ?? 'unknown'}`);
    }
    this.lastUbusResponse = { method, path, message, ok: true, response: data };
    return data.data as T;
  }

  /**
   * 官方 App 统一使用 `media: "app_android"`；部分旧固件只识别 `app_ios`。
   * 仅在设备返回 UBUS 业务错误时回退一次，网络/鉴权错误不重试。
   */
  private async ubusWithMediaFallback<T = Record<string, unknown>>(
    deviceId: string,
    method: string,
    buildMessage: MediaMessageBuilder,
  ): Promise<T> {
    try {
      return await this.ubus<T>(deviceId, method, PLAYER_UBUS_PATH, buildMessage(APP_MEDIA));
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith('MINA_UBUS_FAILED')) {
        throw error;
      }
      return this.ubus<T>(deviceId, method, PLAYER_UBUS_PATH, buildMessage(LEGACY_APP_MEDIA));
    }
  }

  async getStatus(deviceId: string): Promise<MinaStatusInfo> {
    const data = await this.ubus(deviceId, 'player_get_play_status', PLAYER_UBUS_PATH, {});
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
      await this.ubusWithMediaFallback(deviceId, 'player_stop', (media) => ({ media }));
    } catch {
      /* 部分型号不支持 player_stop，pause + operation(stop) 已足够 */
    }
  }

  async playUrl(deviceId: string, url: string): Promise<void> {
    await this.stop(deviceId);
    await this.ubusWithMediaFallback(deviceId, 'player_play_url', (media) => ({
      url,
      type: 2,
      media,
    }));
  }

  async playMusicUrl(
    deviceId: string,
    url: string,
    title?: string,
    artist?: string,
    durationMs?: number,
  ): Promise<void> {
    await this.stop(deviceId);
    const audioId = DEFAULT_MUSIC_AUDIO_ID;
    const music = {
      payload: {
        audio_type: 'MUSIC',
        needs_loadmore: false,
        play_behavior: 'REPLACE_ALL',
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
            stream: {
              url,
              authentication: false,
              redirect: false,
              duration_in_ms: Math.max(0, Math.round(durationMs ?? 0)),
              offset_in_ms: 0,
            },
            offset: 0,
            ...(title ? { title } : {}),
            ...(artist ? { artist } : {}),
          },
        ],
        list_params: {
          listId: '-1',
          loadmore_offset: 0,
          origin: 'xiaowei',
          type: 'SONGBOOK',
        },
      },
    };

    await this.ubusWithMediaFallback(deviceId, 'player_play_music', (media) => ({
      media,
      startaudioid: audioId,
      startOffset: 0,
      loadMoreOffset: 1,
      dialog_id: randomDialogId(),
      music: JSON.stringify(music),
    }));
  }

  async operation(
    deviceId: string,
    action: 'play' | 'pause' | 'stop' | 'next' | 'prev',
  ): Promise<void> {
    await this.ubusWithMediaFallback(deviceId, 'player_play_operation', (media) => ({
      action,
      media,
    }));
  }

  async seek(deviceId: string, positionMs: number): Promise<void> {
    await this.ubusWithMediaFallback(deviceId, 'player_set_positon', (media) => ({
      position: Math.max(0, Math.round(positionMs)),
      media,
    }));
  }

  async setVolume(deviceId: string, volume: number): Promise<void> {
    const value = Math.min(100, Math.max(0, Math.round(volume)));
    await this.ubusWithMediaFallback(deviceId, 'player_set_volume', (media) => ({
      volume: value,
      media,
    }));
  }

  async setLoop(deviceId: string, deviceValue: number): Promise<void> {
    await this.ubusWithMediaFallback(deviceId, 'player_set_loop', (media) => ({
      type: deviceValue,
      media,
    }));
  }
}
