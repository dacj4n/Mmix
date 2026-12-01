const COOKIE_ATTRIBUTES = new Set([
  'path',
  'domain',
  'expires',
  'max-age',
  'secure',
  'httponly',
  'samesite',
]);

export function mergeCookie(current: string, next: string | undefined): string {
  const values = new Map<string, string>();

  for (const part of `${current};${next ?? ''}`.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }

    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (!key || COOKIE_ATTRIBUTES.has(key.toLowerCase())) {
      continue;
    }

    values.set(key, value);
  }

  return Array.from(values, ([key, value]) => `${key}=${value}`).join('; ');
}

export function hasLoginCookie(cookie: string): boolean {
  return /(?:^|;\s*)MUSIC_U=/.test(cookie);
}
