import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, runMigrations, schema, type DatabaseHandle } from '@mmix/database';
import type { CoreConfig } from '../config.js';
import { DeviceService } from './device-service.js';
import type { XiaomiAuthService } from './xiaomi-auth-service.js';

const config: CoreConfig = {
  host: '127.0.0.1',
  port: 0,
  token: 'test-token-at-least-16-characters',
  masterKey: 'test-master-key-at-least-16-characters',
  mediaSecret: 'test-media-secret-at-least-16',
  mediaHost: '192.168.1.10',
  mediaPort: 14362,
  dbPath: ':memory:',
  dataDir: process.cwd(),
  musicDir: process.cwd(),
  allowedOrigins: [],
  version: '0.2.0-test',
};

const databases: DatabaseHandle[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  while (databases.length > 0) {
    databases.pop()?.close();
  }
});

function ubusResponse(payload: unknown): Response {
  return new Response(JSON.stringify({ code: 0, data: payload }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function createService() {
  const database = openDatabase(':memory:');
  runMigrations(database);
  databases.push(database);
  const now = new Date().toISOString();

  database.db
    .insert(schema.providerAccounts)
    .values({
      id: 'account-1',
      provider: 'miot',
      providerUserId: 'user-1',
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
      model: 'L05B',
      online: 1,
      capabilitiesJson: '{}',
      createdAt: now,
    })
    .run();

  let accountPresent = true;
  const credentials = {
    userId: 'user-1',
    passToken: 'pass-token',
    deviceId: 'phone-1',
    services: {
      micoapi: {
        userId: 'user-1',
        serviceToken: 'old-token',
        ssecurity: 'secret',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      },
    },
  };
  const refreshedCredentials = {
    ...credentials,
    services: {
      micoapi: {
        ...credentials.services.micoapi,
        serviceToken: 'new-token',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    },
  };

  const xiaomi = {
    ensureFreshCredentials: vi.fn(async () => credentials),
    refreshCredentials: vi.fn(async () => refreshedCredentials),
    getAccount: vi.fn(() => (accountPresent ? { id: 'account-1' } : undefined)),
    getCredentials: vi.fn(() => credentials),
    logout: vi.fn(() => {
      accountPresent = false;
    }),
  };

  const service = new DeviceService(database, xiaomi as unknown as XiaomiAuthService, config);
  return { service, xiaomi, setAccountPresent: (value: boolean) => (accountPresent = value) };
}

describe('DeviceService Xiaomi auth lifecycle', () => {
  it('refreshes the token with passToken and retries after a 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(
        ubusResponse({
          code: 0,
          info: JSON.stringify({
            status: 1,
            volume: 30,
            play_song_detail: { position: 1200, duration: 180000 },
          }),
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const { service, xiaomi } = createService();

    const status = await service.status('device-1');

    expect(xiaomi.refreshCredentials).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(status).toMatchObject({ online: true, state: 'playing', positionMs: 1200 });
  });

  it('returns ACCOUNT_EXPIRED when the refresh fails due to expired login', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { service, xiaomi, setAccountPresent } = createService();
    xiaomi.refreshCredentials.mockImplementation(async () => {
      setAccountPresent(false);
      return null;
    });

    await expect(service.status('device-1')).rejects.toMatchObject({
      code: 'ACCOUNT_EXPIRED',
      statusCode: 401,
    });
    expect(xiaomi.getAccount()).toBeUndefined();
  });

  it('keeps the session on transient refresh failures', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { service, xiaomi } = createService();
    xiaomi.refreshCredentials.mockImplementation(async () => null);

    await expect(service.status('device-1')).rejects.toMatchObject({
      code: 'CAST_FAILED',
      statusCode: 502,
    });
    expect(xiaomi.getAccount()).toBeDefined();
  });
});
