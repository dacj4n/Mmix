import { describe, expect, it } from 'vitest';
import { mapPlaylist, mapSong } from './mapper.js';

describe('netease mapper', () => {
  it('maps a song to the unified model', () => {
    const track = mapSong({
      id: 123,
      name: '晴天',
      ar: [{ name: '周杰伦' }],
      al: { name: '叶惠美', picUrl: 'https://example.com/cover.jpg' },
      dt: 269000,
    });

    expect(track).toMatchObject({
      id: '123',
      provider: 'netease',
      providerTrackId: '123',
      title: '晴天',
      artists: ['周杰伦'],
      album: '叶惠美',
      durationMs: 269000,
    });
  });

  it('drops invalid songs', () => {
    expect(mapSong({ name: 'missing id' })).toBeNull();
  });

  it('maps a playlist to the unified model', () => {
    const playlist = mapPlaylist({
      id: 456,
      name: '我的歌单',
      coverImgUrl: 'https://example.com/list.jpg',
      trackCount: 12,
      subscribed: true,
    });

    expect(playlist).toMatchObject({
      provider: 'netease',
      providerPlaylistId: '456',
      name: '我的歌单',
      trackCount: 12,
      isFavorite: true,
    });
  });
});
