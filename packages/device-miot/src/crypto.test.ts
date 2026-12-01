import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createClientSign, extractNonce, stripXiaomiPrefix } from './crypto.js';

describe('xiaomi helpers', () => {
  it('strips xiaomi json prefix', () => {
    expect(stripXiaomiPrefix('&&&START&&&{"code":0}')).toBe('{"code":0}');
  });

  it('extracts large nonce as string', () => {
    expect(extractNonce('{"nonce":12345678901234567890}')).toBe('12345678901234567890');
  });

  it('creates client sign', () => {
    const expected = createHash('sha1').update('nonce=123&secret').digest('base64');
    expect(createClientSign('123', 'secret')).toBe(expected);
  });
});
