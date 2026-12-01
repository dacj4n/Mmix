import { createHash, randomBytes } from 'node:crypto';

export function randomDeviceId(): string {
  return randomBytes(12).toString('hex');
}

export function randomRequestId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = randomBytes(30);
  let result = 'app_ios_';
  for (const byte of bytes) {
    result += alphabet[byte % alphabet.length];
  }
  return result;
}

export function stripXiaomiPrefix(text: string): string {
  return text.replace(/^\s*&&&START&&&/, '').trim();
}

export function parseXiaomiJson<T>(text: string): T {
  return JSON.parse(stripXiaomiPrefix(text)) as T;
}

export function extractNonce(rawText: string): string {
  const match = rawText.match(/"nonce"\s*:\s*"?(\d+)"?/);
  if (!match?.[1]) {
    throw new Error('小米登录响应缺少 nonce');
  }
  return match[1];
}

export function createClientSign(nonce: string, ssecurity: string): string {
  return createHash('sha1').update(`nonce=${nonce}&${ssecurity}`).digest('base64');
}
