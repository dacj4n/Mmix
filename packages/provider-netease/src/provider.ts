import { createRequire } from 'node:module';
import QRCode from 'qrcode';
import { AppError } from '@mmix/core';
import type {
  LoginQr,
  Page,
  PageInput,
  Playlist,
  ProviderUser,
  ResolvedStream,
  Track,
} from '@mmix/core';
import type {
  LoginPollResult,
  Lyrics,
  MusicProvider,
  SearchInput,
  StreamOptions,
} from '@mmix/provider-sdk';
import { hasLoginCookie, mergeCookie } from './cookie.js';
import { mapPlaylists, mapSongs } from './mapper.js';
import type { NcmApi, NcmProfile } from './ncm-types.js';

const require = createRequire(import.meta.url);
const ncm = require('netease-cloud-music-api-alger') as NcmApi;

const DEFAULT_LEVEL = 'standard';

type LoginCode = 800 | 801 | 802 | 803;

type NcmUrlItem = {
  url?: string | null;
  type?: string;
  br?: number;
  size?: number;
  expi?: number;
  fee?: number;
};

function ncmErrorMessage(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  const value = error as {
    body?: { code?: number; message?: string; msg?: string };
    message?: string;
  };
  const message = value.body?.message ?? value.body?.msg ?? value.message;
  if (message) {
    return message;
  }

  return value.body?.code === undefined
    ? undefined
    : `网易云接口返回错误码 ${String(value.body.code)}`;
}

export class NeteaseProvider implements MusicProvider {
  readonly id = 'netease';
  readonly name = '网易云音乐';

  private cookie = '';
  private user: ProviderUser | null = null;

  setCookie(cookie: string): void {
    this.cookie = cookie;
    this.user = null;
  }

  getCookie(): string {
    return this.cookie;
  }

  async createLoginQr(): Promise<LoginQr> {
    const response = await ncm.login_qr_key({ cookie: this.cookie });
    const key = response.body.data?.unikey;
    if (!key) {
      throw new AppError('PROVIDER_UNAVAILABLE', '无法创建网易云登录二维码', 502);
    }

    const qrUrl = `https://music.163.com/login?codekey=${key}`;
    const image = await QRCode.toDataURL(qrUrl, {
      margin: 1,
      width: 320,
      color: { dark: '#0b0d12', light: '#ffffff' },
    });

    return {
      key,
      image,
      expiresAt: new Date(Date.now() + 3 * 60 * 1000).toISOString(),
    };
  }

  async pollLoginQr(key: string): Promise<LoginPollResult> {
    const response = await ncm.login_qr_check({ key, cookie: this.cookie });
    const code = response.body.code as LoginCode | undefined;
    const message = response.body.message;

    if (code === 800) {
      return { status: 'expired', message: message ?? '二维码已过期' };
    }

    if (code === 801) {
      return { status: 'waiting', message: message ?? '等待扫码' };
    }

    if (code === 802) {
      return { status: 'scanned', message: message ?? '已扫码，等待确认' };
    }

    if (code !== 803) {
      return {
        status: 'error',
        message: message ?? `网易云登录返回未知状态: ${String(code)}`,
      };
    }

    const merged = mergeCookie(this.cookie, response.body.cookie);
    if (!hasLoginCookie(merged)) {
      return { status: 'error', message: '登录确认成功，但未获取到 MUSIC_U Cookie' };
    }

    this.cookie = merged;
    this.user = null;
    const user = await this.getCurrentUser();

    return {
      status: 'confirmed',
      message: '登录成功',
      cookie: merged,
      user,
    };
  }

  async getCurrentUser(): Promise<ProviderUser> {
    const response = await ncm.user_account({ cookie: this.cookie });
    const profile = response.body.profile;
    if (!profile?.userId) {
      throw new AppError('ACCOUNT_EXPIRED', '网易云登录已失效，请重新登录', 401);
    }

    this.user = this.mapUser(profile);
    return this.user;
  }

  async logout(): Promise<void> {
    try {
      await ncm.logout({ cookie: this.cookie });
    } finally {
      this.cookie = '';
      this.user = null;
    }
  }

  async search(input: SearchInput): Promise<Page<Track>> {
    const response = await ncm.cloudsearch({
      keywords: input.query,
      type: 1,
      limit: input.limit,
      offset: input.offset,
      cookie: this.cookie,
    });
    const result = response.body.result;
    const items = mapSongs(result?.songs);

    return {
      items,
      offset: input.offset,
      limit: input.limit,
      ...(result?.songCount === undefined ? {} : { total: result.songCount }),
      hasMore: items.length >= input.limit,
    };
  }

  async getPlaylists(): Promise<Playlist[]> {
    const user = await this.ensureUser();
    const response = await ncm.user_playlist({
      uid: user.id,
      limit: 1000,
      offset: 0,
      cookie: this.cookie,
    });

    return mapPlaylists(response.body.playlist);
  }

  async getPlaylistTracks(playlistId: string, page: PageInput): Promise<Page<Track>> {
    const response = await ncm.playlist_track_all({
      id: playlistId,
      limit: page.limit,
      offset: page.offset,
      cookie: this.cookie,
    });
    const items = mapSongs(response.body.songs);

    return {
      items,
      offset: page.offset,
      limit: page.limit,
      hasMore: items.length >= page.limit,
    };
  }

  async getFavorites(page: PageInput): Promise<Page<Track>> {
    const user = await this.ensureUser();
    const response = await ncm.likelist({ uid: user.id, cookie: this.cookie });
    const ids = (response.body.ids ?? []).slice(page.offset, page.offset + page.limit);
    if (ids.length === 0) {
      return {
        items: [],
        offset: page.offset,
        limit: page.limit,
        total: response.body.ids?.length ?? 0,
        hasMore: false,
      };
    }

    const detail = await ncm.song_detail({ ids: ids.join(','), cookie: this.cookie });
    const items = mapSongs(detail.body.songs);

    return {
      items,
      offset: page.offset,
      limit: page.limit,
      total: response.body.ids?.length ?? 0,
      hasMore: page.offset + ids.length < (response.body.ids?.length ?? 0),
    };
  }

  async addFavorite(trackId: string): Promise<void> {
    const response = await ncm.like({ id: trackId, like: true, cookie: this.cookie });
    if (response.body.code !== 200) {
      throw new AppError('PROVIDER_UNAVAILABLE', '收藏歌曲失败', 502);
    }
  }

  async removeFavorite(trackId: string): Promise<void> {
    const response = await ncm.like({ id: trackId, like: false, cookie: this.cookie });
    if (response.body.code !== 200) {
      throw new AppError('PROVIDER_UNAVAILABLE', '取消收藏失败', 502);
    }
  }

  async getTrack(trackId: string): Promise<Track> {
    const response = await ncm.song_detail({ ids: trackId, cookie: this.cookie });
    const track = mapSongs(response.body.songs)[0];
    if (!track) {
      throw new AppError('TRACK_UNPLAYABLE', '未找到歌曲', 404);
    }

    return track;
  }

  async getLyrics(trackId: string): Promise<Lyrics | null> {
    const response = await ncm.lyric_new({ id: trackId, cookie: this.cookie });
    const original = response.body.lrc?.lyric;
    if (!original) {
      return null;
    }

    return {
      original,
      ...(response.body.tlyric?.lyric ? { translated: response.body.tlyric.lyric } : {}),
    };
  }

  async resolveStream(trackId: string, options?: StreamOptions): Promise<ResolvedStream> {
    const level = options?.quality ?? DEFAULT_LEVEL;
    let item: NcmUrlItem | undefined;
    let primaryError: unknown;

    try {
      const response = await ncm.song_url_v1({
        id: trackId,
        level,
        cookie: this.cookie,
      });
      item = response.body.data?.[0];
    } catch (error) {
      primaryError = error;
    }

    if (!item?.url) {
      try {
        const fallback = await ncm.song_url({
          id: trackId,
          br: 320000,
          cookie: this.cookie,
        });
        item = fallback.body.data?.[0];
      } catch (fallbackError) {
        primaryError ??= fallbackError;
      }
    }

    if (!item?.url) {
      throw new AppError(
        'TRACK_UNPLAYABLE',
        ncmErrorMessage(primaryError) ?? '该歌曲当前不可播放，可能是版权或账号权限限制',
        409,
      );
    }

    return {
      url: item.url,
      mimeType: mimeTypeFor(item.type),
      headers: {
        Referer: 'https://music.163.com/',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        Accept: '*/*',
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      ...(item.size === undefined ? {} : { contentLength: item.size }),
      ...(item.br === undefined ? {} : { bitrate: item.br }),
      expiresAt:
        item.expi === undefined
          ? undefined
          : new Date(Date.now() + Math.max(60, item.expi) * 1000).toISOString(),
    };
  }

  private async ensureUser(): Promise<ProviderUser> {
    if (this.user) {
      return this.user;
    }

    return this.getCurrentUser();
  }

  private mapUser(profile: NcmProfile): ProviderUser {
    return {
      id: String(profile.userId),
      displayName: profile.nickname ?? '网易云用户',
      ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
    };
  }
}

function mimeTypeFor(type: string | undefined): string {
  switch (type?.toLowerCase()) {
    case 'flac':
      return 'audio/flac';
    case 'm4a':
    case 'aac':
      return 'audio/mp4';
    case 'mp3':
    default:
      return 'audio/mpeg';
  }
}
