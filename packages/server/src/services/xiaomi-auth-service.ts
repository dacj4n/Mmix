import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { LoginStatus } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { exchangeServiceToken, MiotQrLogin, type MiotCredentials } from '@mmix/device-miot';
import type { SecretBox } from '../crypto/secret-box.js';

const TOKEN_REFRESH_WINDOW_MS = 4 * 60 * 60 * 1000;

export type XiaomiQrChallenge = {
  sessionId: string;
  imageUrl: string;
  loginUrl?: string;
};

export type XiaomiStatus = {
  loggedIn: boolean;
  userId?: string;
  expiresAt?: string;
};

export class XiaomiAuthService {
  private readonly qrLogin = new MiotQrLogin();
  private refreshPromise: Promise<MiotCredentials | null> | null = null;

  constructor(
    private readonly database: DatabaseHandle,
    private readonly secretBox: SecretBox,
  ) {}

  async createQr(): Promise<XiaomiQrChallenge> {
    const challenge = await this.qrLogin.create();
    return {
      sessionId: challenge.sessionId,
      imageUrl: challenge.imageUrl,
      ...(challenge.loginUrl ? { loginUrl: challenge.loginUrl } : {}),
    };
  }

  async pollQr(sessionId: string): Promise<{ status: LoginStatus; message?: string }> {
    const result = await this.qrLogin.poll(sessionId);
    if (result.status === 'confirmed' && result.credentials) {
      this.saveCredentials(result.credentials);
    }
    return { status: result.status, ...(result.message ? { message: result.message } : {}) };
  }

  status(): XiaomiStatus {
    const account = this.findAccount();
    if (!account) {
      return { loggedIn: false };
    }
    const credentials = this.decrypt(account.encryptedPayload);
    if (!credentials || (!credentials.services.micoapi?.serviceToken && !credentials.passToken)) {
      this.logout();
      return { loggedIn: false };
    }
    return {
      loggedIn: true,
      userId: credentials.userId ?? account.providerUserId,
      expiresAt: credentials.services.micoapi?.expiresAt,
    };
  }

  getAccount(): typeof schema.providerAccounts.$inferSelect | undefined {
    return this.findAccount();
  }

  getCredentials(): MiotCredentials | null {
    const account = this.findAccount();
    return account ? this.decrypt(account.encryptedPayload) : null;
  }

  async ensureFreshCredentials(): Promise<MiotCredentials | null> {
    const credentials = this.getCredentials();
    if (!credentials) {
      return null;
    }
    const service = credentials.services.micoapi;
    if (service?.serviceToken && Number.isFinite(Date.parse(service.expiresAt))) {
      if (Date.parse(service.expiresAt) - Date.now() > TOKEN_REFRESH_WINDOW_MS) {
        return credentials;
      }
    }

    const refreshed = await this.refreshCredentials();
    if (refreshed) {
      return refreshed;
    }
    // 网络波动导致续期失败时继续尝试旧凭据，只有账号被判定失效时才会退出登录。
    return this.findAccount() ? credentials : null;
  }

  async refreshCredentials(): Promise<MiotCredentials | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    this.refreshPromise = this.doRefreshCredentials().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  private async doRefreshCredentials(): Promise<MiotCredentials | null> {
    const account = this.findAccount();
    if (!account) {
      return null;
    }
    const current = this.decrypt(account.encryptedPayload);
    if (!current?.passToken) {
      this.logout();
      return null;
    }

    try {
      const service = await exchangeServiceToken(
        current.passToken,
        current.userId,
        'micoapi',
        current.deviceId,
        current.cUserId,
      );
      const next: MiotCredentials = {
        ...current,
        services: { ...current.services, micoapi: service },
      };
      this.saveCredentials(next);
      return next;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'MI_ACCOUNT_EXPIRED') {
        this.logout();
      }
      return null;
    }
  }

  logout(): void {
    const account = this.findAccount();
    if (account) {
      this.database.db
        .delete(schema.providerAccounts)
        .where(eq(schema.providerAccounts.id, account.id))
        .run();
    }
  }

  private findAccount(): typeof schema.providerAccounts.$inferSelect | undefined {
    return this.database.db
      .select()
      .from(schema.providerAccounts)
      .where(eq(schema.providerAccounts.provider, 'miot'))
      .orderBy(desc(schema.providerAccounts.updatedAt))
      .get();
  }

  private saveCredentials(credentials: MiotCredentials): void {
    const now = new Date().toISOString();
    const encryptedPayload = Buffer.from(
      this.secretBox.encryptString(JSON.stringify(credentials)),
      'utf8',
    );
    const existing = this.database.db
      .select()
      .from(schema.providerAccounts)
      .where(
        and(
          eq(schema.providerAccounts.provider, 'miot'),
          eq(schema.providerAccounts.providerUserId, credentials.userId),
        ),
      )
      .get();

    if (existing) {
      this.database.db
        .update(schema.providerAccounts)
        .set({
          encryptedPayload,
          status: 'active',
          updatedAt: now,
        })
        .where(eq(schema.providerAccounts.id, existing.id))
        .run();
      return;
    }

    this.database.db
      .insert(schema.providerAccounts)
      .values({
        id: randomUUID(),
        provider: 'miot',
        providerUserId: credentials.userId,
        displayName: '小米账号',
        encryptedPayload,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  private decrypt(payload: Buffer): MiotCredentials | null {
    try {
      return JSON.parse(this.secretBox.decryptString(payload.toString('utf8'))) as MiotCredentials;
    } catch {
      return null;
    }
  }
}
