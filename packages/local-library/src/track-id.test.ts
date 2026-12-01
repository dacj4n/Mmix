import { describe, expect, it } from 'vitest';
import { createLocalTrackId, normalizeRelativePath } from './track-id.js';

describe('local track id', () => {
  it('normalizes Windows separators', () => {
    expect(normalizeRelativePath('Album\\Song.mp3')).toBe('album/song.mp3');
  });

  it('creates stable ids for the same root and path', () => {
    const first = createLocalTrackId('ROOT', 'Album\\Song.mp3');
    const second = createLocalTrackId('root', 'album/song.mp3');
    expect(first).toBe(second);
    expect(first).toHaveLength(40);
  });
});
