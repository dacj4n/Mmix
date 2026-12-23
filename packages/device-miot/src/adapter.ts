import type { Device, DeviceCapabilities, PlayMode, PlayRequest } from '@mmix/core';
import type { DeviceAdapter, DeviceStatus } from '@mmix/device-sdk';
import { LOOP_MODE_DEVICE_VALUES, MI_DEFAULT_VOLUME, MUSIC_API_MODELS } from './constants.js';
import { MinaClient } from './mina-client.js';
import type { MiotCredentials, MinaDeviceRaw, MinaStatusInfo } from './types.js';
import { withPlaybackParams } from './url.js';

const CAPABILITIES: DeviceCapabilities = {
  playUrl: true,
  playMusicApi: false,
  pause: true,
  resume: true,
  stop: true,
  seek: true,
  volume: true,
  playMode: true,
  speed: false,
};

function isOnline(presence: MinaDeviceRaw['presence']): boolean {
  if (typeof presence === 'boolean') {
    return presence;
  }
  if (typeof presence === 'number') {
    return presence === 1;
  }
  return presence === 'online';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function needsMusicApi(model?: string): boolean {
  if (!model) {
    return false;
  }
  const upper = model.toUpperCase();
  return MUSIC_API_MODELS.some((item) => upper.includes(item));
}

function mapState(info: MinaStatusInfo): DeviceStatus['state'] {
  const value = Number(info.status ?? 0);
  if (value === 1) {
    return 'playing';
  }
  if (value === 2) {
    return 'paused';
  }
  if (value === 0 || value === 3) {
    return 'stopped';
  }
  return 'idle';
}

function mapLoopMode(loopType?: number): PlayMode | undefined {
  if (loopType === 0) {
    return 'single';
  }
  if (loopType === 1) {
    return 'loop';
  }
  if (loopType === 2) {
    return 'order';
  }
  if (loopType === 3) {
    return 'random';
  }
  return undefined;
}

function toAudioId(detail: MinaStatusInfo['play_song_detail']): string | undefined {
  if (!detail) {
    return undefined;
  }
  const audioId = detail.audio_id ?? detail.musicID;
  if (audioId === undefined || audioId === null || audioId === 0 || audioId === '0') {
    return undefined;
  }
  return String(audioId);
}

export class MiotDeviceAdapter implements DeviceAdapter {
  readonly id = 'miot';
  readonly name = '小米 MIoT';

  private readonly client: MinaClient;
  private readonly lastRequests = new Map<string, PlayRequest>();
  private readonly deviceModels: Map<string, string>;

  constructor(
    private readonly credentials: MiotCredentials,
    client?: MinaClient,
    deviceModels: Map<string, string> = new Map(),
  ) {
    this.client = client ?? new MinaClient(credentials);
    this.deviceModels = deviceModels;
  }

  setDeviceModels(models: Map<string, string>): void {
    this.deviceModels.clear();
    for (const [id, model] of models) {
      this.deviceModels.set(id, model);
    }
  }

  async listDevices(): Promise<Device[]> {
    const devices = await this.client.listDevices();
    const now = new Date().toISOString();

    return devices.map((device) => {
      const model = device.model ?? device.hardware;
      if (model) {
        this.deviceModels.set(device.deviceID, model);
      }
      return {
        id: device.deviceID,
        provider: 'miot' as const,
        providerDeviceId: device.deviceID,
        name: device.alias || device.name || device.deviceID,
        model,
        accountId: this.credentials.userId,
        online: isOnline(device.presence),
        capabilities: {
          ...CAPABILITIES,
          playUrl: !needsMusicApi(model),
          playMusicApi: needsMusicApi(model),
        },
        lastSeenAt: now,
      };
    });
  }

  getLastUbusResponse(): unknown {
    return this.client.lastUbusResponse;
  }

  async getDeviceInfo(deviceId: string): Promise<MinaDeviceRaw | null> {
    return this.client.getDeviceInfo(deviceId);
  }

  async getDeviceStatus(deviceId: string): Promise<DeviceStatus> {
    try {
      const info = await this.client.getStatus(deviceId);
      const detail = info.play_song_detail;
      const audioId = toAudioId(detail);
      const mode = mapLoopMode(info.loop_type);
      return {
        deviceId,
        online: true,
        state: mapState(info),
        ...(detail?.position !== undefined
          ? { positionMs: Math.max(0, Math.round(detail.position)) }
          : {}),
        ...(detail?.duration !== undefined
          ? { durationMs: Math.max(0, Math.round(detail.duration)) }
          : {}),
        ...(info.volume !== undefined ? { volume: info.volume } : {}),
        ...(audioId ? { audioId } : {}),
        ...(mode ? { mode } : {}),
      };
    } catch (error) {
      return {
        deviceId,
        online: false,
        state: 'error',
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async play(
    deviceId: string,
    request: PlayRequest,
    options?: { urlSeek?: boolean },
  ): Promise<void> {
    this.lastRequests.set(deviceId, request);
    const useUrlSeek = options?.urlSeek === true;
    const url = withPlaybackParams(
      request.url,
      useUrlSeek ? request.positionMs : undefined,
      request.speed,
    );
    const seekTarget =
      !useUrlSeek && request.positionMs && request.positionMs > 0
        ? Math.round(request.positionMs)
        : null;
    const model = this.deviceModels.get(deviceId);
    const useMusicApi = needsMusicApi(model);

    const playWithMusicApi = async (): Promise<void> => {
      await this.client.playMusicUrl(
        deviceId,
        url,
        request.title,
        request.artist,
        request.durationMs,
      );
    };
    const playWithUrl = async (): Promise<void> => {
      await this.client.playUrl(deviceId, url);
    };

    const first = useMusicApi ? playWithMusicApi : playWithUrl;
    const fallback = useMusicApi ? playWithUrl : playWithMusicApi;

    const sendSeek = async (): Promise<void> => {
      if (seekTarget === null) {
        return;
      }
      try {
        await this.client.seek(deviceId, seekTarget);
      } catch {
        /* 设备端 seek 不可用时依赖 URL ?seek= 回退（由 adapter.seek 触发重播） */
      }
    };

    const attempt = async (
      player: () => Promise<void>,
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        await player();
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
      await sendSeek();
      const ok = await this.waitForPlaying(deviceId);
      if (ok) {
        await sendSeek();
      }
      return { ok };
    };

    const firstResult = await attempt(first);
    if (!firstResult.ok) {
      const fallbackResult = await attempt(fallback);
      if (!fallbackResult.ok) {
        const reasons = [firstResult.error, fallbackResult.error].filter((item): item is string =>
          Boolean(item),
        );
        throw new Error(reasons.length > 0 ? `CAST_FAILED: ${reasons.join(' / ')}` : 'CAST_FAILED');
      }
    }

    await this.client.setVolume(deviceId, request.volume ?? MI_DEFAULT_VOLUME);
  }

  private async waitForPlaying(deviceId: string, attempts = 5): Promise<boolean> {
    for (let index = 0; index < attempts; index += 1) {
      await sleep(1000);
      try {
        const info = await this.client.getStatus(deviceId);
        if (mapState(info) === 'playing') {
          return true;
        }
      } catch {
        /* retry */
      }
    }
    return false;
  }

  async pause(deviceId: string): Promise<void> {
    await this.client.operation(deviceId, 'pause');
  }

  async resume(deviceId: string): Promise<void> {
    await this.client.operation(deviceId, 'play');
  }

  async stop(deviceId: string): Promise<void> {
    this.lastRequests.delete(deviceId);
    await this.client.stop(deviceId);
  }

  async seek(deviceId: string, positionMs: number): Promise<void> {
    const position = Math.max(0, Math.round(positionMs));
    try {
      await this.client.seek(deviceId, position);
      const request = this.lastRequests.get(deviceId);
      if (request) {
        this.lastRequests.set(deviceId, { ...request, positionMs: position });
      }
      return;
    } catch {
      const request = this.lastRequests.get(deviceId);
      if (!request) {
        throw new Error('NO_ACTIVE_PLAYBACK');
      }
      await this.play(deviceId, { ...request, positionMs: position }, { urlSeek: true });
    }
  }

  async setVolume(deviceId: string, volume: number): Promise<void> {
    await this.client.setVolume(deviceId, volume);
  }

  async setMode(deviceId: string, mode: PlayMode): Promise<void> {
    const deviceValue = LOOP_MODE_DEVICE_VALUES[mode];
    await this.client.setLoop(deviceId, deviceValue);
  }

  async setSpeed(deviceId: string, speed: number): Promise<void> {
    const request = this.lastRequests.get(deviceId);
    if (!request) {
      throw new Error('NO_ACTIVE_PLAYBACK');
    }
    await this.play(deviceId, { ...request, speed });
  }
}
