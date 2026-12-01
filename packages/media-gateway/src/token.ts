import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export type MediaSourceType = 'upstream' | 'local';

export type MediaTokenInput = {
  sessionId: string;
  trackId: string;
  sourceType: MediaSourceType;
  ttlSeconds?: number;
};

export type MediaTokenPayload = {
  sessionId: string;
  trackId: string;
  sourceType: MediaSourceType;
  iat: number;
  exp: number;
  nonce: string;
};

export class MediaTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaTokenError';
  }
}

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url');
}

export function createMediaToken(
  input: MediaTokenInput,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  if (secret.length < 16) {
    throw new MediaTokenError('media token secret must be at least 16 characters');
  }

  const ttlSeconds = input.ttlSeconds ?? 600;
  if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
    throw new MediaTokenError('ttlSeconds must be a positive integer');
  }

  const payload: MediaTokenPayload = {
    sessionId: input.sessionId,
    trackId: input.trackId,
    sourceType: input.sourceType,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    nonce: randomBytes(8).toString('hex'),
  };

  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function verifyMediaToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): MediaTokenPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new MediaTokenError('invalid media token format');
  }

  const [body, signature] = parts;
  if (!body || !signature) {
    throw new MediaTokenError('invalid media token format');
  }

  const expected = sign(body, secret);
  const actualBuffer = Buffer.from(signature, 'base64url');
  const expectedBuffer = Buffer.from(expected, 'base64url');
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    throw new MediaTokenError('invalid media token signature');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    throw new MediaTokenError('invalid media token payload');
  }

  if (!isMediaTokenPayload(parsed)) {
    throw new MediaTokenError('invalid media token payload');
  }

  if (parsed.exp <= nowSeconds) {
    throw new MediaTokenError('media token expired');
  }

  return parsed;
}

function isMediaTokenPayload(value: unknown): value is MediaTokenPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const payload = value as Record<string, unknown>;
  return (
    typeof payload.sessionId === 'string' &&
    typeof payload.trackId === 'string' &&
    (payload.sourceType === 'upstream' || payload.sourceType === 'local') &&
    typeof payload.iat === 'number' &&
    typeof payload.exp === 'number' &&
    typeof payload.nonce === 'string'
  );
}
