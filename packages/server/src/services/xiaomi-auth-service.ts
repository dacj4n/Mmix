import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { LoginStatus } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { MiotQrLogin, type MiotCredentials } from '@mmix/device-miot';
import type { SecretBox } from '../crypto/secret-box.js';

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
    return {
      loggedIn: true,
      userId: credentials?.userId ?? account.providerUserId,
      expiresAt: credentials?.services.micoapi?.expiresAt,
    };
  }

  getAccount(): typeof schema.providerAccounts.$inferSelect | undefined {
    return this.findAccount();
  }

  getCredentials(): MiotCredentials | null {
    const account = this.findAccount();
    return account ? this.decrypt(account.encryptedPayload) : null;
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
