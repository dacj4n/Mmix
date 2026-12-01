import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { AppError, type LoginQr, type ProviderUser } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import type { NeteaseProvider } from '@mmix/provider-netease';
import type { LoginPollResult } from '@mmix/provider-sdk';
import type { SecretBox } from '../crypto/secret-box.js';

type Credentials = {
  cookie: string;
};

export type AuthMe = {
  authenticated: boolean;
  user?: ProviderUser;
  error?: string;
};

export type ActiveAccount = {
  accountId: string;
  uid: string;
};

export class AuthService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly provider: NeteaseProvider,
    private readonly secretBox: SecretBox,
  ) {}

  createQr(): Promise<LoginQr> {
    return this.provider.createLoginQr();
  }

  async pollQr(key: string): Promise<LoginPollResult> {
    const result = await this.provider.pollLoginQr(key);
    if (result.status === 'confirmed' && result.cookie && result.user) {
      this.saveAccount(result.cookie, result.user);
    }

    return result;
  }

  async loginWithCookie(cookie: string): Promise<ProviderUser> {
    const normalized = cookie.trim();
    if (!normalized) {
      throw new AppError('UNAUTHORIZED', 'Cookie 不能为空', 400);
    }

    this.provider.setCookie(normalized);
    const user = await this.provider.getCurrentUser();
    this.saveAccount(normalized, user);
    return user;
  }

  async getMe(): Promise<AuthMe> {
    const account = this.findAccount();
    if (!account) {
      return { authenticated: false };
    }

    try {
      const credentials = this.readCredentials(account.encryptedPayload);
      this.provider.setCookie(credentials.cookie);
      const user = await this.provider.getCurrentUser();
      this.touchAccount(account.id, user);
      return { authenticated: true, user };
    } catch (error) {
      this.markExpired(account.id);
      return {
        authenticated: false,
        error: error instanceof Error ? error.message : '网易云登录已失效',
      };
    }
  }

  requireAccount(): ActiveAccount {
    const account = this.findAccount();
    if (!account || account.status !== 'active') {
      throw new AppError('ACCOUNT_EXPIRED', '请先登录网易云', 401);
    }

    const credentials = this.readCredentials(account.encryptedPayload);
    this.provider.setCookie(credentials.cookie);

    return {
      accountId: account.id,
      uid: account.providerUserId,
    };
  }

  getStoredUser(): ProviderUser | null {
    const account = this.findAccount();
    if (!account) {
      return null;
    }

    return {
      id: account.providerUserId,
      displayName: account.displayName,
    };
  }

  async logout(): Promise<void> {
    const account = this.findAccount();
    try {
      await this.provider.logout();
    } finally {
      if (account) {
        this.database.db
          .delete(schema.providerAccounts)
          .where(eq(schema.providerAccounts.id, account.id))
          .run();
      }
    }
  }

  private findAccount(): typeof schema.providerAccounts.$inferSelect | undefined {
    return this.database.db
      .select()
      .from(schema.providerAccounts)
      .where(eq(schema.providerAccounts.provider, 'netease'))
      .orderBy(desc(schema.providerAccounts.updatedAt))
      .get();
  }

  private saveAccount(cookie: string, user: ProviderUser): void {
    const now = new Date().toISOString();
    const encryptedPayload = Buffer.from(
      this.secretBox.encryptString(JSON.stringify({ cookie } satisfies Credentials)),
      'utf8',
    );
    const existing = this.database.db
      .select()
      .from(schema.providerAccounts)
      .where(
        and(
          eq(schema.providerAccounts.provider, 'netease'),
          eq(schema.providerAccounts.providerUserId, user.id),
        ),
      )
      .get();

    if (existing) {
      this.database.db
        .update(schema.providerAccounts)
        .set({
          displayName: user.displayName,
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
        provider: 'netease',
        providerUserId: user.id,
        displayName: user.displayName,
        encryptedPayload,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  private touchAccount(accountId: string, user: ProviderUser): void {
    this.database.db
      .update(schema.providerAccounts)
      .set({
        displayName: user.displayName,
        status: 'active',
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.providerAccounts.id, accountId))
      .run();
  }

  private markExpired(accountId: string): void {
    this.database.db
      .update(schema.providerAccounts)
      .set({ status: 'expired', updatedAt: new Date().toISOString() })
      .where(eq(schema.providerAccounts.id, accountId))
      .run();
  }

  private readCredentials(payload: Buffer): Credentials {
    const credentials = this.secretBox.decryptJson<Credentials>(payload);
    if (!credentials.cookie) {
      throw new Error('stored credentials are incomplete');
    }

    return credentials;
  }
}
