import { createHash, randomBytes } from 'node:crypto';
import { APP_REQUEST_ID_PREFIX } from './constants.js';

const REQUEST_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function randomId(length: number): string {
  const bytes = randomBytes(length);
  let result = APP_REQUEST_ID_PREFIX;
  for (const byte of bytes) {
    result += REQUEST_ALPHABET[byte % REQUEST_ALPHABET.length];
  }
  return result;
}

export function randomDeviceId(): string {
  return randomBytes(12).toString('hex');
}

export function randomRequestId(): string {
  return randomId(30);
}

export function randomDialogId(): string {
  return randomId(20);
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
