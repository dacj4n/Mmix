import { describe, expect, it } from 'vitest';
import { createMediaToken, MediaTokenError, verifyMediaToken } from './token.js';

const secret = 'dev-secret-at-least-16-chars';

describe('media token', () => {
  it('round-trips a local media token', () => {
    const token = createMediaToken(
      { sessionId: 'session-1', trackId: 'track-1', sourceType: 'local' },
      secret,
      1_000,
    );

    const payload = verifyMediaToken(token, secret, 1_001);
    expect(payload.sessionId).toBe('session-1');
    expect(payload.trackId).toBe('track-1');
    expect(payload.sourceType).toBe('local');
  });

  it('rejects an expired token', () => {
    const token = createMediaToken(
      { sessionId: 'session-1', trackId: 'track-1', sourceType: 'upstream', ttlSeconds: 10 },
      secret,
      1_000,
    );

    expect(() => verifyMediaToken(token, secret, 1_011)).toThrow(MediaTokenError);
  });

  it('rejects a tampered token', () => {
    const token = createMediaToken(
      { sessionId: 'session-1', trackId: 'track-1', sourceType: 'local' },
      secret,
      1_000,
    );
    const [body = '', signature = ''] = token.split('.');
    const tamperedBody = `${body.startsWith('A') ? 'B' : 'A'}${body.slice(1)}`;
    const tampered = `${tamperedBody}.${signature}`;

    expect(() => verifyMediaToken(tampered, secret, 1_001)).toThrow(MediaTokenError);
  });
});
