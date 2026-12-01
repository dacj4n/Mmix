import { describe, expect, it } from 'vitest';
import { withPlaybackParams } from './url.js';

describe('withPlaybackParams', () => {
  it('adds seek and speed parameters', () => {
    const url = withPlaybackParams('http://192.168.1.10:12860/media/token', 12_345, 1.5);
    const parsed = new URL(url);

    expect(parsed.searchParams.get('seek')).toBe('12');
    expect(parsed.searchParams.get('speed')).toBe('1.5');
  });

  it('replaces existing parameters', () => {
    const url = withPlaybackParams('http://192.168.1.10/media/token?seek=1&speed=2', 30_000, 1);
    const parsed = new URL(url);

    expect(parsed.searchParams.get('seek')).toBe('30');
    expect(parsed.searchParams.get('speed')).toBe('2');
  });
});
