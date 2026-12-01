import { describe, expect, it } from 'vitest';
import { SecretBox } from './secret-box.js';

describe('SecretBox', () => {
  it('round-trips a string', () => {
    const box = new SecretBox('test-master-key-at-least-16');
    const encrypted = box.encryptString('{"cookie":"MUSIC_U=abc"}');

    expect(encrypted).not.toContain('MUSIC_U');
    expect(box.decryptString(encrypted)).toBe('{"cookie":"MUSIC_U=abc"}');
  });

  it('rejects tampered payloads', () => {
    const box = new SecretBox('test-master-key-at-least-16');
    const encrypted = box.encryptString('secret');
    const parts = encrypted.split(':');
    const ciphertext = parts[3] ?? '';
    const tamperedCiphertext = `${ciphertext.startsWith('A') ? 'B' : 'A'}${ciphertext.slice(1)}`;
    parts[3] = tamperedCiphertext;

    expect(() => box.decryptString(parts.join(':'))).toThrow();
  });
});
