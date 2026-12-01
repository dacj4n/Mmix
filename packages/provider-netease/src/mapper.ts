import type { Playlist, Track } from '@mmix/core';
import type { NcmPlaylist, NcmSong } from './ncm-types.js';

export function mapSong(song: NcmSong): Track | null {
  if (song.id === undefined || !song.name) {
    return null;
  }

  const artists = song.ar ?? song.artists ?? [];
  const album = song.al ?? song.album;
  const durationMs = song.dt ?? song.duration;

  return {
    id: String(song.id),
    provider: 'netease',
    providerTrackId: String(song.id),
    title: song.name,
    artists: artists.map((artist) => artist.name).filter((name): name is string => Boolean(name)),
    ...(album?.name ? { album: album.name } : {}),
    ...(durationMs ? { durationMs } : {}),
    ...(album?.picUrl ? { coverUrl: album.picUrl } : {}),
    playable: true,
  };
}

export function mapSongs(songs: NcmSong[] | undefined): Track[] {
  return (songs ?? []).map(mapSong).filter((track): track is Track => track !== null);
}

export function mapPlaylist(playlist: NcmPlaylist): Playlist | null {
  if (playlist.id === undefined || !playlist.name) {
    return null;
  }

  return {
    id: String(playlist.id),
    provider: 'netease',
    providerPlaylistId: String(playlist.id),
    name: playlist.name,
    ...(playlist.coverImgUrl ? { coverUrl: playlist.coverImgUrl } : {}),
    ...(playlist.trackCount === undefined ? {} : { trackCount: playlist.trackCount }),
    isFavorite: Boolean(playlist.subscribed),
  };
}

export function mapPlaylists(playlists: NcmPlaylist[] | undefined): Playlist[] {
  return (playlists ?? [])
    .map(mapPlaylist)
    .filter((playlist): playlist is Playlist => playlist !== null);
}
