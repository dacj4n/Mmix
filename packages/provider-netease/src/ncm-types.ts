export type NcmResponse<T> = {
  status: number;
  body: T;
  cookie?: string[];
};

export type NcmApi = {
  login_qr_key(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ data?: { unikey?: string } }>>;
  login_qr_check(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ code?: number; message?: string; cookie?: string }>>;
  login_cellphone(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ code?: number; cookie?: string; profile?: NcmProfile }>>;
  login_status(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ data?: { profile?: NcmProfile } }>>;
  user_account(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ account?: { id?: number }; profile?: NcmProfile }>>;
  user_playlist(query: Record<string, unknown>): Promise<NcmResponse<{ playlist?: NcmPlaylist[] }>>;
  playlist_detail(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ playlist?: NcmPlaylist & { trackCount?: number } }>>;
  playlist_track_all(query: Record<string, unknown>): Promise<NcmResponse<{ songs?: NcmSong[] }>>;
  cloudsearch(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ result?: { songs?: NcmSong[]; songCount?: number } }>>;
  song_detail(query: Record<string, unknown>): Promise<NcmResponse<{ songs?: NcmSong[] }>>;
  song_url_v1(query: Record<string, unknown>): Promise<
    NcmResponse<{
      data?: Array<{
        url?: string | null;
        type?: string;
        br?: number;
        size?: number;
        expi?: number;
        fee?: number;
      }>;
    }>
  >;
  song_url(query: Record<string, unknown>): Promise<
    NcmResponse<{
      data?: Array<{
        url?: string | null;
        type?: string;
        br?: number;
        size?: number;
        expi?: number;
        fee?: number;
      }>;
    }>
  >;
  likelist(query: Record<string, unknown>): Promise<NcmResponse<{ ids?: number[] }>>;
  like(query: Record<string, unknown>): Promise<NcmResponse<{ code?: number }>>;
  lyric_new(
    query: Record<string, unknown>,
  ): Promise<NcmResponse<{ lrc?: { lyric?: string }; tlyric?: { lyric?: string } }>>;
  logout(query: Record<string, unknown>): Promise<NcmResponse<{ code?: number }>>;
};

export type NcmProfile = {
  userId?: number;
  nickname?: string;
  avatarUrl?: string;
};

export type NcmArtist = {
  id?: number;
  name?: string;
};

export type NcmSong = {
  id?: number;
  name?: string;
  ar?: NcmArtist[];
  artists?: NcmArtist[];
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string };
  dt?: number;
  duration?: number;
  fee?: number;
};

export type NcmPlaylist = {
  id?: number;
  name?: string;
  coverImgUrl?: string;
  trackCount?: number;
  subscribed?: boolean;
  specialType?: number;
};
