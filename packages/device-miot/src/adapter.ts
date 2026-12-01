import type { Device, DeviceCapabilities, PlayRequest } from '@mmix/core';
import type { DeviceAdapter, DeviceStatus } from '@mmix/device-sdk';
import { MI_DEFAULT_VOLUME, MUSIC_API_MODELS } from './constants.js';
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
  playMode: false,
  speed: true,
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

function toMilliseconds(value?: number): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  return Math.round(value > 1000 ? value : value * 1000);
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

export class MiotDeviceAdapter implements DeviceAdapter {
  readonly id = 'miot';
  readonly name = '小米 MIoT';

  private readonly client: MinaClient;
  private readonly lastRequests = new Map<string, PlayRequest>();

  constructor(
    private readonly credentials: MiotCredentials,
    client?: MinaClient,
    private readonly deviceModels: Map<string, string> = new Map(),
  ) {
    this.client = client ?? new MinaClient(credentials);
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
      return {
        deviceId,
        online: true,
        state: mapState(info),
        ...(detail?.position !== undefined ? { positionMs: toMilliseconds(detail.position) } : {}),
        ...(detail?.duration !== undefined ? { durationMs: toMilliseconds(detail.duration) } : {}),
        ...(info.volume !== undefined ? { volume: info.volume } : {}),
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

  async play(deviceId: string, request: PlayRequest): Promise<void> {
    this.lastRequests.set(deviceId, request);
    const url = withPlaybackParams(request.url, request.positionMs, request.speed);
    const model = this.deviceModels.get(deviceId);
    const useMusicApi = needsMusicApi(model);

    const playWithMusicApi = async (): Promise<void> => {
      await this.client.playMusicUrl(deviceId, url, request.title, request.artist);
    };
    const playWithUrl = async (): Promise<void> => {
      await this.client.playUrl(deviceId, url);
    };

    const first = useMusicApi ? playWithMusicApi : playWithUrl;
    const fallback = useMusicApi ? playWithUrl : playWithMusicApi;

    await first();
    if (!(await this.waitForPlaying(deviceId))) {
      await fallback();
      if (!(await this.waitForPlaying(deviceId))) {
        throw new Error('CAST_FAILED');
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
    const request = this.lastRequests.get(deviceId);
    if (request) {
      await this.play(deviceId, request);
      return;
    }
    await this.client.operation(deviceId, 'play');
  }

  async stop(deviceId: string): Promise<void> {
    this.lastRequests.delete(deviceId);
    await this.client.stop(deviceId);
  }

  async seek(deviceId: string, positionMs: number): Promise<void> {
    const request = this.lastRequests.get(deviceId);
    if (!request) {
      throw new Error('NO_ACTIVE_PLAYBACK');
    }
    await this.play(deviceId, { ...request, positionMs });
  }

  async setVolume(deviceId: string, volume: number): Promise<void> {
    await this.client.setVolume(deviceId, volume);
  }

  async setMode(): Promise<void> {
    throw new Error('DEVICE_UNSUPPORTED');
  }

  async setSpeed(deviceId: string, speed: number): Promise<void> {
    const request = this.lastRequests.get(deviceId);
    if (!request) {
      throw new Error('NO_ACTIVE_PLAYBACK');
    }
    await this.play(deviceId, { ...request, speed });
  }
}
