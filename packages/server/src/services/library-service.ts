import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { AppError, type Page, type PageInput, type Playlist, type Track } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import type { NeteaseProvider } from '@mmix/provider-netease';
import type { SearchInput } from '@mmix/provider-sdk';
import type { AuthService } from './auth-service.js';

type TrackRow = typeof schema.tracks.$inferSelect;
type PlaylistRow = typeof schema.playlists.$inferSelect;

export class LibraryService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly provider: NeteaseProvider,
    private readonly auth: AuthService,
  ) {}

  async search(input: SearchInput): Promise<Page<Track>> {
    this.auth.requireAccount();
    const page = await this.provider.search(input);
    return {
      ...page,
      items: page.items.map((track) => this.saveTrack(track)),
    };
  }

  async getPlaylists(): Promise<Playlist[]> {
    const account = this.auth.requireAccount();
    const playlists = await this.provider.getPlaylists();
    return playlists.map((playlist) => this.savePlaylist(playlist, account.accountId));
  }

  async getPlaylist(playlistId: string): Promise<Playlist> {
    const row = this.database.db
      .select()
      .from(schema.playlists)
      .where(eq(schema.playlists.id, playlistId))
      .get();

    if (!row) {
      throw new AppError('PROVIDER_UNAVAILABLE', '歌单不存在', 404);
    }

    return this.mapPlaylistRow(row);
  }

  async getPlaylistTracks(playlistId: string, page: PageInput): Promise<Page<Track>> {
    this.auth.requireAccount();
    const row = this.database.db
      .select()
      .from(schema.playlists)
      .where(eq(schema.playlists.id, playlistId))
      .get();

    if (!row) {
      throw new AppError('PROVIDER_UNAVAILABLE', '歌单不存在', 404);
    }

    const result = await this.provider.getPlaylistTracks(row.providerPlaylistId, page);
    return {
      ...result,
      items: result.items.map((track) => this.saveTrack(track)),
    };
  }

  async getFavorites(page: PageInput): Promise<Page<Track>> {
    this.auth.requireAccount();
    const result = await this.provider.getFavorites(page);
    return {
      ...result,
      items: result.items.map((track) => this.saveTrack(track)),
    };
  }

  async addFavorite(trackId: string): Promise<void> {
    this.auth.requireAccount();
    const row = this.getTrackRow(trackId);
    await this.provider.addFavorite(row.providerTrackId);
  }

  async removeFavorite(trackId: string): Promise<void> {
    this.auth.requireAccount();
    const row = this.getTrackRow(trackId);
    await this.provider.removeFavorite(row.providerTrackId);
  }

  async getTrack(trackId: string): Promise<Track> {
    const row = this.getTrackRow(trackId);
    return this.mapTrackRow(row);
  }

  async getTracks(trackIds: string[]): Promise<Track[]> {
    if (trackIds.length === 0) {
      return [];
    }

    const rows = this.database.db
      .select()
      .from(schema.tracks)
      .where(inArray(schema.tracks.id, trackIds))
      .all();
    const byId = new Map(rows.map((row) => [row.id, this.mapTrackRow(row)]));

    return trackIds.flatMap((trackId) => {
      const track = byId.get(trackId);
      return track ? [track] : [];
    });
  }

  async getLyrics(trackId: string) {
    this.auth.requireAccount();
    const row = this.getTrackRow(trackId);
    return this.provider.getLyrics(row.providerTrackId);
  }

  saveTrack(track: Track): Track {
    const now = new Date().toISOString();
    const existing = this.database.db
      .select()
      .from(schema.tracks)
      .where(
        and(
          eq(schema.tracks.provider, track.provider),
          eq(schema.tracks.providerTrackId, track.providerTrackId),
        ),
      )
      .get();

    const values = {
      provider: track.provider,
      providerTrackId: track.providerTrackId,
      title: track.title,
      artistsJson: JSON.stringify(track.artists),
      album: track.album ?? null,
      durationMs: track.durationMs ?? null,
      coverUrl: track.coverUrl ?? null,
      playable: track.playable === false ? 0 : 1,
      rawJson: null,
      updatedAt: now,
    };

    if (existing) {
      this.database.db
        .update(schema.tracks)
        .set(values)
        .where(eq(schema.tracks.id, existing.id))
        .run();
      return { ...track, id: existing.id };
    }

    const id = randomUUID();
    this.database.db
      .insert(schema.tracks)
      .values({
        id,
        ...values,
      })
      .run();

    return { ...track, id };
  }

  private savePlaylist(playlist: Playlist, accountId: string): Playlist {
    const now = new Date().toISOString();
    const existing = this.database.db
      .select()
      .from(schema.playlists)
      .where(
        and(
          eq(schema.playlists.provider, playlist.provider),
          eq(schema.playlists.providerPlaylistId, playlist.providerPlaylistId),
        ),
      )
      .get();

    const values = {
      provider: playlist.provider,
      providerPlaylistId: playlist.providerPlaylistId,
      accountId,
      name: playlist.name,
      coverUrl: playlist.coverUrl ?? null,
      trackCount: playlist.trackCount ?? null,
      isFavorite: playlist.isFavorite ? 1 : 0,
      updatedAt: now,
    };

    if (existing) {
      this.database.db
        .update(schema.playlists)
        .set(values)
        .where(eq(schema.playlists.id, existing.id))
        .run();
      return { ...playlist, id: existing.id };
    }

    const id = randomUUID();
    this.database.db
      .insert(schema.playlists)
      .values({
        id,
        ...values,
      })
      .run();

    return { ...playlist, id };
  }

  private getTrackRow(trackId: string): TrackRow {
    const row = this.database.db
      .select()
      .from(schema.tracks)
      .where(eq(schema.tracks.id, trackId))
      .get();

    if (!row) {
      throw new AppError('TRACK_UNPLAYABLE', '歌曲不存在', 404);
    }

    return row;
  }

  private mapTrackRow(row: TrackRow): Track {
    return {
      id: row.id,
      provider: row.provider,
      providerTrackId: row.providerTrackId,
      title: row.title,
      artists: JSON.parse(row.artistsJson) as string[],
      ...(row.album ? { album: row.album } : {}),
      ...(row.durationMs === null ? {} : { durationMs: row.durationMs }),
      ...(row.coverUrl ? { coverUrl: row.coverUrl } : {}),
      playable: row.playable === 1,
    };
  }

  private mapPlaylistRow(row: PlaylistRow): Playlist {
    return {
      id: row.id,
      provider: row.provider,
      providerPlaylistId: row.providerPlaylistId,
      name: row.name,
      ...(row.coverUrl ? { coverUrl: row.coverUrl } : {}),
      ...(row.trackCount === null ? {} : { trackCount: row.trackCount }),
      isFavorite: row.isFavorite === 1,
    };
  }
}
