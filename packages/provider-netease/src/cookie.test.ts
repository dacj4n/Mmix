import { describe, expect, it } from 'vitest';
import { hasLoginCookie, mergeCookie } from './cookie.js';

describe('cookie merge', () => {
  it('merges values and filters attributes', () => {
    const merged = mergeCookie(
      'MUSIC_U=old; NMTID=first',
      'MUSIC_U=new; Max-Age=315360000; Path=/; NMTID=second; __csrf=token',
    );

    expect(merged).toContain('MUSIC_U=new');
    expect(merged).toContain('NMTID=second');
    expect(merged).toContain('__csrf=token');
    expect(merged).not.toContain('Max-Age');
    expect(merged).not.toContain('Path=');
  });

  it('detects a login cookie', () => {
    expect(hasLoginCookie('MUSIC_U=abc')).toBe(true);
    expect(hasLoginCookie('NMTID=abc')).toBe(false);
  });
});
