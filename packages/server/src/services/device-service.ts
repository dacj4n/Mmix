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

const ACCOUNT_EXPIRED_PATTERN =
  /MI_ACCOUNT_EXPIRED|serviceToken|invalid token|unauthorized|登录.*(失效|过期)|未登录/i;

function isAccountExpiredText(message: string | undefined): boolean {
  return typeof message === 'string' && ACCOUNT_EXPIRED_PATTERN.test(message);
}

function isAccountExpiredError(error: unknown): boolean {
  if (error instanceof AppError) {
    return error.code === 'ACCOUNT_EXPIRED';
  }
  const message = error instanceof Error ? error.message : String(error);
  return isAccountExpiredText(message);
}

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
      await this.runWithXiaomi((adapter) =>
        adapter.play(row.providerDeviceId, {
          deviceId: row.providerDeviceId,
          url,
          title: 'MMIX 连通性测试',
          artist: 'MMIX',
          durationMs: 8000,
          volume: MI_DEFAULT_VOLUME,
        }),
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'ACCOUNT_EXPIRED') {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError('CAST_FAILED', `音箱未能开始播放：${message}`, 502);
    }

    return { url };
  }

  async stop(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    try {
      await this.runWithXiaomi((adapter) => adapter.stop(row.providerDeviceId));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  async playTrack(deviceId: string, request: Omit<PlayRequest, 'deviceId'>): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    try {
      await this.runWithXiaomi((adapter) =>
        adapter.play(row.providerDeviceId, {
          ...request,
          deviceId: row.providerDeviceId,
        }),
      );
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
    const providerDeviceId = row.providerDeviceId;

    try {
      await this.runWithXiaomi(async (adapter) => {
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
      });
    } catch (error) {
      throw this.toDeviceError(error, command === 'seek' ? 'SEEK_FAILED' : 'CAST_FAILED');
    }
  }

  async info(deviceId: string): Promise<MinaDeviceRaw | null> {
    const row = this.getDeviceRow(deviceId);
    let raw: MinaDeviceRaw | null;
    try {
      raw = await this.runWithXiaomi((adapter) => adapter.getDeviceInfo(row.providerDeviceId));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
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
    try {
      await this.runWithXiaomi((adapter) => adapter.setVolume(row.providerDeviceId, volume));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  async play(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    try {
      await this.runWithXiaomi((adapter) => adapter.resume(row.providerDeviceId));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  async pause(deviceId: string): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    try {
      await this.runWithXiaomi((adapter) => adapter.pause(row.providerDeviceId));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  async setMode(deviceId: string, mode: PlayMode): Promise<void> {
    const row = this.getDeviceRow(deviceId);
    try {
      await this.runWithXiaomi((adapter) => adapter.setMode(row.providerDeviceId, mode));
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
  }

  private accountExpiredError(): AppError {
    return new AppError('ACCOUNT_EXPIRED', '小米账号登录已失效，请重新登录', 401);
  }

  private async runWithXiaomi<T>(action: (adapter: MiotDeviceAdapter) => Promise<T>): Promise<T> {
    const credentials = await this.xiaomi.ensureFreshCredentials();
    if (!credentials) {
      if (this.xiaomi.getAccount()) {
        throw new AppError('CAST_FAILED', '小米账号续期失败，请稍后重试', 502);
      }
      throw this.accountExpiredError();
    }

    try {
      return await action(this.createAdapter(credentials));
    } catch (error) {
      if (!isAccountExpiredError(error)) {
        throw error;
      }
      return this.retryWithRefreshedCredentials(action);
    }
  }

  private async retryWithRefreshedCredentials<T>(
    action: (adapter: MiotDeviceAdapter) => Promise<T>,
  ): Promise<T> {
    const refreshed = await this.xiaomi.refreshCredentials();
    if (!refreshed) {
      if (this.xiaomi.getAccount()) {
        throw new AppError('CAST_FAILED', '小米账号续期失败，请稍后重试', 502);
      }
      throw this.accountExpiredError();
    }

    try {
      return await action(this.createAdapter(refreshed));
    } catch (error) {
      if (isAccountExpiredError(error)) {
        this.xiaomi.logout();
        throw this.accountExpiredError();
      }
      throw error;
    }
  }

  private toDeviceError(error: unknown, code: 'CAST_FAILED' | 'SEEK_FAILED'): AppError {
    if (error instanceof AppError) {
      return error;
    }
    if (isAccountExpiredError(error)) {
      return this.accountExpiredError();
    }
    const message = error instanceof Error ? error.message : String(error);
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
    const account = this.xiaomi.getAccount();
    if (!account) {
      throw this.accountExpiredError();
    }

    let devices: Device[];
    try {
      devices = await this.runWithXiaomi((adapter) => adapter.listDevices());
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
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

    try {
      return await this.runWithXiaomi(async (adapter) => {
        const status = await adapter.getDeviceStatus(row.providerDeviceId);
        if (status.state === 'error' && isAccountExpiredText(status.errorMessage)) {
          throw new Error('MI_ACCOUNT_EXPIRED');
        }
        return status;
      });
    } catch (error) {
      throw this.toDeviceError(error, 'CAST_FAILED');
    }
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
