import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

const VERSION = 'v1';
const SALT = 'mmix-secret-box';

export class SecretBox {
  private readonly key: Buffer;

  constructor(masterKey: string) {
    if (masterKey.length < 16) {
      throw new Error('master key must be at least 16 characters');
    }

    this.key = scryptSync(masterKey, SALT, 32);
  }

  encryptString(value: string): string {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return [
      VERSION,
      nonce.toString('base64url'),
      tag.toString('base64url'),
      encrypted.toString('base64url'),
    ].join(':');
  }

  decryptString(payload: string): string {
    const [version, noncePart, tagPart, encryptedPart] = payload.split(':');
    if (version !== VERSION || !noncePart || !tagPart || !encryptedPart) {
      throw new Error('invalid encrypted payload');
    }

    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(noncePart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  encryptJson(value: unknown): Buffer {
    return Buffer.from(this.encryptString(JSON.stringify(value)), 'utf8');
  }

  decryptJson<T>(payload: Buffer): T {
    return JSON.parse(this.decryptString(payload.toString('utf8'))) as T;
  }
}
