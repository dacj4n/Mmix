import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, runMigrations, schema, type DatabaseHandle } from '@mmix/database';
import type { MiotCredentials } from '@mmix/device-miot';
import { SecretBox } from '../crypto/secret-box.js';
import { XiaomiAuthService } from './xiaomi-auth-service.js';

const masterKey = 'test-master-key-at-least-16-characters';
const databases: DatabaseHandle[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  while (databases.length > 0) {
    databases.pop()?.close();
  }
});

function createService(credentials: MiotCredentials): {
  service: XiaomiAuthService;
  database: DatabaseHandle;
  secretBox: SecretBox;
} {
  const database = openDatabase(':memory:');
  runMigrations(database);
  databases.push(database);
  const secretBox = new SecretBox(masterKey);
  const service = new XiaomiAuthService(database, secretBox);
  const now = new Date().toISOString();

  database.db
    .insert(schema.providerAccounts)
    .values({
      id: 'account-1',
      provider: 'miot',
      providerUserId: credentials.userId,
      displayName: '小米账号',
      encryptedPayload: Buffer.from(secretBox.encryptString(JSON.stringify(credentials)), 'utf8'),
      status: 'active',
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return { service, database, secretBox };
}

function credentialsWith(overrides: Partial<MiotCredentials> = {}): MiotCredentials {
  return {
    userId: 'user-1',
    passToken: 'pass-token',
    cUserId: 'c-user',
    deviceId: 'device-1',
    services: {
      micoapi: {
        userId: 'user-1',
        serviceToken: 'old-token',
        ssecurity: 'old-security',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      },
    },
    ...overrides,
  };
}

function jsonText(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function mockTokenExchange(): ReturnType<typeof vi.fn> {
  const loginResponse = new Response(
    JSON.stringify({
      location: 'https://account.xiaomi.com/identity/authStart?sid=micoapi',
      ssecurity: 'new-security',
      userId: 'user-1',
      nonce: '123456789',
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
  Object.defineProperty(loginResponse, 'url', {
    value: 'https://account.xiaomi.com/pass/serviceLogin',
  });
  const redirectResponse = new Response(null, {
    status: 302,
    headers: {
      location: 'https://account.xiaomi.com/identity/callback',
      'set-cookie': 'serviceToken=new-token; Path=/; Max-Age=86400',
    },
  });
  Object.defineProperty(redirectResponse, 'url', {
    value: 'https://account.xiaomi.com/identity/authStart?sid=micoapi',
  });
  const callbackResponse = new Response(null, { status: 200 });
  Object.defineProperty(callbackResponse, 'url', {
    value: 'https://account.xiaomi.com/identity/callback',
  });
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(loginResponse)
    .mockResolvedValueOnce(redirectResponse)
    .mockResolvedValueOnce(callbackResponse);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('XiaomiAuthService', () => {
  it('renews the service token with passToken when it is near expiry', async () => {
    const fetchMock = mockTokenExchange();
    const { service, database, secretBox } = createService(credentialsWith());

    const refreshed = await service.ensureFreshCredentials();

    expect(fetchMock).toHaveBeenCalled();
    expect(refreshed?.services.micoapi?.serviceToken).toBe('new-token');
    expect(refreshed?.services.micoapi?.ssecurity).toBe('new-security');
    const stored = database.db.select().from(schema.providerAccounts).get();
    const decoded = secretBox.decryptString(stored?.encryptedPayload.toString('utf8') ?? '');
    expect(JSON.parse(decoded)).toMatchObject({
      services: { micoapi: { serviceToken: 'new-token' } },
    });
    expect(service.status().loggedIn).toBe(true);
  });

  it('keeps fresh credentials without calling Xiaomi', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const credentials = credentialsWith({
      services: {
        micoapi: {
          userId: 'user-1',
          serviceToken: 'fresh-token',
          ssecurity: 'security',
          expiresAt: new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString(),
        },
      },
    });
    const { service } = createService(credentials);

    const resolved = await service.ensureFreshCredentials();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resolved?.services.micoapi?.serviceToken).toBe('fresh-token');
  });

  it('logs out when Xiaomi rejects the passToken', async () => {
    const fetchMock = vi.fn(async () => jsonText({ code: 70016, message: 'login expired' }));
    vi.stubGlobal('fetch', fetchMock);
    const { service } = createService(credentialsWith());

    const relaxed = await service.ensureFreshCredentials();

    expect(relaxed).toBeNull();
    expect(service.status().loggedIn).toBe(false);
    expect(service.getAccount()).toBeUndefined();
  });

  it('keeps the account on transient network failures', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    vi.stubGlobal('fetch', fetchMock);
    const { service } = createService(credentialsWith());

    const relaxed = await service.ensureFreshCredentials();

    expect(fetchMock).toHaveBeenCalled();
    expect(relaxed?.services.micoapi?.serviceToken).toBe('old-token');
    expect(service.status().loggedIn).toBe(true);
  });
});
