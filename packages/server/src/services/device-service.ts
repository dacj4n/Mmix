import { writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { AppError, type Device, type PlayMode, type PlayRequest } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { createMediaToken } from '@mmix/media-gateway';
import {
  MI_DEFAULT_VOLUME,
  MUSIC_API_MODELS,
  MiotDeviceAdapter,
  type MinaDeviceRaw,
  type MiotCredentials,
} from '@mmix/device-miot';
import type { DeviceStatus } from '@mmix/device-sdk';
import type { CoreConfig } from '../config.js';
import type { XiaomiAuthService } from './xiaomi-auth-service.js';

export type MediaConfig = {
  host: string;
  port: number;
  baseUrl: string;
};

export type NetworkInterface = {
  name: string;
  address: string;
};

export class DeviceService {
  private readonly adapters = new Map<string, { adapter: MiotDeviceAdapter; token: string }>();

  constructor(
    private readonly database: DatabaseHandle,
    private readonly xiaomi: XiaomiAuthService,
    private readonly config: CoreConfig,
  ) {}

  mediaConfig(): MediaConfig {
    const host = this.config.mediaHost;
    const port = this.config.mediaPort || this.config.port || 12860;
    return {
      host,
      port,
      baseUrl: `http://${host}:${port}`,
    };
  }

  listNetworkInterfaces(): NetworkInterface[] {
    const result: NetworkInterface[] = [];
    for (const [name, entries] of Object.entries(networkInterfaces())) {
      for (const entry of entries ?? []) {
        if (entry.family === 'IPv4' && !entry.internal) {
          result.push({ name, address: entry.address });
        }
      }
    }
    return result;
  }

  updateMediaConfig(host: string, port?: number): MediaConfig {
    const trimmed = host.trim();
    if (!trimmed) {
      throw new AppError('MEDIA_UNREACHABLE', '媒体网关地址不能为空', 400);
    }

    const allowed = this.listNetworkInterfaces().some((item) => item.address === trimmed);
    if (!allowed && trimmed !== '127.0.0.1' && trimmed !== 'localhost') {
      throw new AppError('MEDIA_UNREACHABLE', '请选择本机局域网地址', 400);
    }

    if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      throw new AppError('MEDIA_UNREACHABLE', '媒体端口无效', 400);
    }

    this.config.mediaHost = trimmed;
    if (port !== undefined) {
      this.config.mediaPort = port;
    }

    writeFileSync(
      join(this.config.dataDir, 'media-config.json'),
      JSON.stringify({ host: this.config.mediaHost, port: this.config.mediaPort }, null, 2),
      'utf8',
    );

    return this.mediaConfig();
  }

  async testPlay(deviceId: string): Promise<{ url: string }> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }

    const token = createMediaToken(
      {
        sessionId: 'device-test',
        trackId: 'test-tone',
        sourceType: 'local',
        ttlSeconds: 600,
      },
      this.config.mediaSecret,
    );
    const url = `${this.mediaConfig().baseUrl}/media/test-tone/${token}`;

    try {
      await this.createAdapter(credentials).play(row.providerDeviceId, {
        deviceId: row.providerDeviceId,
        url,
        title: 'MMIX 连通性测试',
        artist: 'MMIX',
        durationMs: 8000,
        volume: MI_DEFAULT_VOLUME,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError('CAST_FAILED', `音箱未能开始播放：${message}`, 502);
    }

    return { url };
  }

  async stop(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    await this.createAdapter(credentials).stop(row.providerDeviceId);
  }

  async playTrack(deviceId: string, request: Omit<PlayRequest, 'deviceId'>): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    try {
      await this.createAdapter(credentials).play(row.providerDeviceId, {
        ...request,
        deviceId: row.providerDeviceId,
      });
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  async command(
    deviceId: string,
    command: 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'speed',
    value?: number,
  ): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    const adapter = this.createAdapter(credentials);
    const providerDeviceId = row.providerDeviceId;

    try {
      switch (command) {
        case 'pause':
          await adapter.pause(providerDeviceId);
          return;
        case 'resume':
          await adapter.resume(providerDeviceId);
          return;
        case 'stop':
          await adapter.stop(providerDeviceId);
          return;
        case 'seek':
          await adapter.seek(providerDeviceId, value ?? 0);
          return;
        case 'volume':
          await adapter.setVolume(providerDeviceId, value ?? MI_DEFAULT_VOLUME);
          return;
        case 'speed':
          await adapter.setSpeed(providerDeviceId, value ?? 1);
          return;
      }
    } catch (error) {
      throw this.toDeviceError(error, command === 'seek' ? 'SEEK_FAILED' : 'CAST_FAILED');
    }
  }

  async info(deviceId: string): Promise<MinaDeviceRaw | null> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }

    const raw = await this.createAdapter(credentials).getDeviceInfo(row.providerDeviceId);
    const model = raw?.model ?? raw?.hardware;
    if (model) {
      const upper = model.toUpperCase();
      const useMusicApi = MUSIC_API_MODELS.some((item) => upper.includes(item));
      const capabilities = JSON.parse(row.capabilitiesJson) as Device['capabilities'];
      this.database.db
        .update(schema.devices)
        .set({
          model,
          capabilitiesJson: JSON.stringify({
            ...capabilities,
            playUrl: !useMusicApi,
            playMusicApi: useMusicApi,
          }),
        })
        .where(eq(schema.devices.id, row.id))
        .run();
    }
    return raw;
  }

  async setVolume(deviceId: string, volume: number): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    await this.createAdapter(credentials).setVolume(row.providerDeviceId, volume);
  }

  async play(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    await this.createAdapter(credentials).resume(row.providerDeviceId);
  }

  async pause(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    await this.createAdapter(credentials).pause(row.providerDeviceId);
  }

  async setMode(deviceId: string, mode: PlayMode): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    try {
      await this.createAdapter(credentials).setMode(row.providerDeviceId, mode);
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  private toDeviceError(error: unknown, code: 'CAST_FAILED' | 'SEEK_FAILED'): AppError {
    if (error instanceof AppError) {
      return error;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message === 'MI_ACCOUNT_EXPIRED') {
      return new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    const detail = message.startsWith('CAST_FAILED')
      ? message.slice('CAST_FAILED'.length).replace(/^:\s*/, '')
      : message;
    return new AppError(code, detail ? `音箱控制失败：${detail}` : '音箱控制失败', 502);
  }

  list(): Device[] {
    return this.database.db
      .select()
      .from(schema.devices)
      .all()
      .map((row) => this.mapRow(row));
  }

  async refresh(): Promise<Device[]> {
    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }
    const account = this.xiaomi.getAccount();
    if (!account) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }

    const adapter = this.createAdapter(credentials);
    const devices = await adapter.listDevices();
    const now = new Date().toISOString();

    for (const device of devices) {
      const values = {
        accountId: account.id,
        providerDeviceId: device.providerDeviceId,
        name: device.name,
        model: device.model ?? null,
        online: device.online ? 1 : 0,
        capabilitiesJson: JSON.stringify(device.capabilities),
        lastSeenAt: device.lastSeenAt ?? now,
      };

      const existing = this.database.db
        .select()
        .from(schema.devices)
        .where(
          and(
            eq(schema.devices.accountId, account.id),
            eq(schema.devices.providerDeviceId, device.providerDeviceId),
          ),
        )
        .get();

      if (existing) {
        this.database.db
          .update(schema.devices)
          .set(values)
          .where(eq(schema.devices.id, existing.id))
          .run();
      } else {
        this.database.db
          .insert(schema.devices)
          .values({ id: device.id, createdAt: now, ...values })
          .run();
      }
    }

    return this.list();
  }

  async status(deviceId: string): Promise<DeviceStatus> {
    const row = this.database.db
      .select()
      .from(schema.devices)
      .where(eq(schema.devices.id, deviceId))
      .get();
    if (!row) {
      throw new AppError('DEVICE_OFFLINE', '设备不存在', 404);
    }

    const credentials = this.xiaomi.getCredentials();
    if (!credentials) {
      throw new AppError('ACCOUNT_EXPIRED', '小米账号未登录或已过期', 401);
    }

    return this.createAdapter(credentials).getDeviceStatus(row.providerDeviceId);
  }

  private createAdapter(credentials: MiotCredentials): MiotDeviceAdapter {
    const models = new Map(
      this.database.db
        .select()
        .from(schema.devices)
        .all()
        .map((row) => [row.providerDeviceId, row.model ?? '']),
    );
    const token = credentials.services.micoapi?.serviceToken ?? '';
    const cached = this.adapters.get(credentials.userId);
    if (cached && cached.token === token) {
      cached.adapter.setDeviceModels(models);
      return cached.adapter;
    }

    const adapter = new MiotDeviceAdapter(credentials, undefined, models);
    this.adapters.set(credentials.userId, { adapter, token });
    return adapter;
  }

  lastResponse(): unknown {
    const entry = Array.from(this.adapters.values()).at(-1);
    return entry?.adapter.getLastUbusResponse() ?? null;
  }

  private getDeviceRow(deviceId: string): typeof schema.devices.$inferSelect {
    const row = this.database.db
      .select()
      .from(schema.devices)
      .where(eq(schema.devices.id, deviceId))
      .get();
    if (!row) {
      throw new AppError('DEVICE_OFFLINE', '设备不存在', 404);
    }
    return row;
  }

  private mapRow(row: typeof schema.devices.$inferSelect): Device {
    return {
      id: row.id,
      provider: 'miot',
      providerDeviceId: row.providerDeviceId,
      name: row.name,
      ...(row.model ? { model: row.model } : {}),
      accountId: row.accountId,
      online: row.online === 1,
      capabilities: JSON.parse(row.capabilitiesJson) as Device['capabilities'],
      ...(row.lastSeenAt ? { lastSeenAt: row.lastSeenAt } : {}),
    };
  }
}
