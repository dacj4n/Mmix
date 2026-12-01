import type {
  LoginQr,
  LoginStatus,
  Page,
  PageInput,
  Playlist,
  ProviderUser,
  ResolvedStream,
  Track,
} from '@mmix/core';

export type SearchInput = PageInput & {
  query: string;
  type?: 'song' | 'playlist';
};

export type Lyrics = {
  original: string;
  translated?: string;
};

export type StreamOptions = {
  quality?: 'standard' | 'higher' | 'exhigh';
};

export type LoginPollResult = {
  status: LoginStatus;
  message?: string;
  cookie?: string;
  user?: ProviderUser;
};

export interface MusicProvider {
  readonly id: string;
  readonly name: string;

  setCookie(cookie: string): void;
  getCookie(): string;

  createLoginQr(): Promise<LoginQr>;
  pollLoginQr(key: string): Promise<LoginPollResult>;
  getCurrentUser(): Promise<ProviderUser>;
  logout(): Promise<void>;

  search(input: SearchInput): Promise<Page<Track>>;
  getPlaylists(): Promise<Playlist[]>;
  getPlaylistTracks(playlistId: string, page: PageInput): Promise<Page<Track>>;
  getFavorites(page: PageInput): Promise<Page<Track>>;
  addFavorite(trackId: string): Promise<void>;
  removeFavorite(trackId: string): Promise<void>;

  getTrack(trackId: string): Promise<Track>;
  getLyrics(trackId: string): Promise<Lyrics | null>;

  resolveStream(trackId: string, options?: StreamOptions): Promise<ResolvedStream>;
}
