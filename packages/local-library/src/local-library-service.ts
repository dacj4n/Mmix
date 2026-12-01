import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { and, asc, eq, like, or } from 'drizzle-orm';
import { AppError, type Track } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { parseAudioMetadata } from './metadata.js';
import { scanDirectory, type ScannedFile } from './scanner.js';
import { createLocalTrackId } from './track-id.js';

type RootRow = typeof schema.localScanRoots.$inferSelect;
type FileRow = typeof schema.localFiles.$inferSelect;

export type LocalRootView = {
  id: string;
  path: string;
  isDefault: boolean;
  enabled: boolean;
  scanStatus: string;
  lastScanAt?: string;
  errorMessage?: string;
};

export type LocalTrackView = Track & {
  localFileId: string;
  rootId: string;
  hasCover: boolean;
  missing: boolean;
  fileName: string;
};

export type ScanStatus = {
  running: boolean;
  scanned: number;
  total: number;
  currentRoot?: string;
  lastError?: string;
  finishedAt?: string;
};

export type LocalFileRecord = {
  id: string;
  trackId: string;
  rootId: string;
  absolutePath: string;
  format?: string;
  mimeType?: string;
  coverCachePath?: string;
};

export class LocalLibraryService {
  private scanning = false;
  private status: ScanStatus = { running: false, scanned: 0, total: 0 };
  private readonly coverDir: string;

  constructor(
    private readonly database: DatabaseHandle,
    private readonly defaultMusicDir: string | undefined,
    dataDir: string,
  ) {
    this.coverDir = join(dataDir, 'cache', 'covers');
  }

  bootstrap(): void {
    if (this.listRoots().length > 0 || !this.defaultMusicDir) {
      return;
    }
    if (!existsSync(this.defaultMusicDir)) {
      return;
    }
    this.addRoot(this.defaultMusicDir, true);
  }

  listRoots(): LocalRootView[] {
    return this.database.db
      .select()
      .from(schema.localScanRoots)
      .orderBy(asc(schema.localScanRoots.createdAt))
      .all()
      .map((row) => this.mapRoot(row));
  }

  addRoot(path: string, isDefault = false): LocalRootView {
    const normalized = resolve(path.trim());
    if (!existsSync(normalized)) {
      throw new AppError('LOCAL_SCAN_FAILED', '目录不存在', 400);
    }

    const existing = this.database.db
      .select()
      .from(schema.localScanRoots)
      .where(eq(schema.localScanRoots.path, normalized))
      .get();
    if (existing) {
      return this.mapRoot(existing);
    }

    const row = {
      id: randomUUID(),
      path: normalized,
      isDefault: isDefault ? 1 : 0,
      enabled: 1,
      scanStatus: 'pending',
      lastScanAt: null,
      errorMessage: null,
      createdAt: new Date().toISOString(),
    };
    this.database.db.insert(schema.localScanRoots).values(row).run();
    return this.mapRoot(row);
  }

  removeRoot(id: string): void {
    this.database.db.delete(schema.localScanRoots).where(eq(schema.localScanRoots.id, id)).run();
  }

  scanStatus(): ScanStatus {
    return { ...this.status };
  }

  async scanAll(): Promise<ScanStatus> {
    if (this.scanning) {
      throw new AppError('LOCAL_SCAN_FAILED', '已有扫描任务正在运行', 409);
    }

    this.scanning = true;
    this.status = { running: true, scanned: 0, total: 0 };
    await mkdir(this.coverDir, { recursive: true });

    try {
      const roots = this.database.db
        .select()
        .from(schema.localScanRoots)
        .where(eq(schema.localScanRoots.enabled, 1))
        .all();

      for (const root of roots) {
        await this.scanRoot(root);
      }

      this.status.running = false;
      this.status.finishedAt = new Date().toISOString();
      return this.scanStatus();
    } catch (error) {
      this.status.running = false;
      this.status.lastError = error instanceof Error ? error.message : String(error);
      this.status.finishedAt = new Date().toISOString();
      return this.scanStatus();
    } finally {
      this.scanning = false;
    }
  }

  listTracks(query?: string, limit = 2000): LocalTrackView[] {
    const pattern = query?.trim() ? `%${query.trim().toLowerCase()}%` : undefined;
    let where = eq(schema.localFiles.missing, 0);
    if (pattern) {
      where = and(
        where,
        or(
          like(schema.tracks.title, pattern),
          like(schema.tracks.artistsJson, pattern),
          like(schema.tracks.album, pattern),
          like(schema.localFiles.fileName, pattern),
        ),
      ) as typeof where;
    }

    return this.database.db
      .select()
      .from(schema.localFiles)
      .innerJoin(schema.tracks, eq(schema.localFiles.trackId, schema.tracks.id))
      .where(where)
      .limit(limit)
      .all()
      .map(({ local_files, tracks }) => this.mapTrack(local_files, tracks));
  }

  getLocalFile(trackId: string): LocalFileRecord | null {
    const row = this.database.db
      .select()
      .from(schema.localFiles)
      .where(eq(schema.localFiles.trackId, trackId))
      .get();
    if (!row || row.missing === 1) {
      return null;
    }

    return {
      id: row.id,
      trackId: row.trackId,
      rootId: row.rootId,
      absolutePath: row.absolutePath,
      ...(row.format ? { format: row.format } : {}),
      ...(row.coverCachePath ? { coverCachePath: row.coverCachePath } : {}),
    };
  }

  async assertSafePath(row: LocalFileRecord): Promise<string> {
    const root = this.database.db
      .select()
      .from(schema.localScanRoots)
      .where(eq(schema.localScanRoots.id, row.rootId))
      .get();
    if (!root || !existsSync(row.absolutePath)) {
      throw new AppError('LOCAL_FILE_MISSING', '本地文件不存在', 404);
    }

    const realFile = await realpath(row.absolutePath);
    const realRoot = await realpath(root.path);
    if (!realFile.startsWith(realRoot)) {
      throw new AppError('LOCAL_FILE_MISSING', '本地文件已逃逸扫描目录', 403);
    }
    return realFile;
  }

  playlists(): Array<{ id: string; title: string; count: number }> {
    const count = this.listTracks().length;
    return [
      { id: 'all', title: '全部本地音乐', count },
      { id: 'recent', title: '最近添加', count: Math.min(count, 100) },
    ];
  }

  private async scanRoot(root: RootRow): Promise<void> {
    this.status.currentRoot = root.path;
    this.database.db
      .update(schema.localScanRoots)
      .set({ scanStatus: 'scanning', errorMessage: null })
      .where(eq(schema.localScanRoots.id, root.id))
      .run();

    const files = await scanDirectory(root.path);
    this.status.total += files.length;
    const seen = new Set<string>();
    const now = new Date().toISOString();

    for (const file of files) {
      const trackId = createLocalTrackId(root.id, file.relativePath);
      seen.add(file.relativePath);
      this.status.scanned += 1;

      const existing = this.database.db
        .select()
        .from(schema.localFiles)
        .where(
          and(
            eq(schema.localFiles.rootId, root.id),
            eq(schema.localFiles.relativePath, file.relativePath),
          ),
        )
        .get();

      if (existing && existing.sizeBytes === file.sizeBytes && existing.mtimeMs === file.mtimeMs) {
        if (existing.missing === 1) {
          this.database.db
            .update(schema.localFiles)
            .set({ missing: 0, lastSeenAt: now })
            .where(eq(schema.localFiles.id, existing.id))
            .run();
        }
        continue;
      }

      const metadata = await parseAudioMetadata(file.absolutePath, this.coverDir);
      this.upsertTrack(trackId, file, metadata);
      this.upsertLocalFile(existing?.id, trackId, root.id, file, metadata, now);
    }

    const tracked = this.database.db
      .select()
      .from(schema.localFiles)
      .where(eq(schema.localFiles.rootId, root.id))
      .all();
    for (const row of tracked) {
      if (!seen.has(row.relativePath) && row.missing === 0) {
        this.database.db
          .update(schema.localFiles)
          .set({ missing: 1 })
          .where(eq(schema.localFiles.id, row.id))
          .run();
      }
    }

    this.database.db
      .update(schema.localScanRoots)
      .set({ scanStatus: 'done', lastScanAt: now, errorMessage: null })
      .where(eq(schema.localScanRoots.id, root.id))
      .run();
  }

  private upsertTrack(
    trackId: string,
    file: ScannedFile,
    metadata: Awaited<ReturnType<typeof parseAudioMetadata>>,
  ): void {
    const values = {
      id: trackId,
      provider: 'local' as const,
      providerTrackId: trackId,
      title: metadata.title,
      artistsJson: JSON.stringify(metadata.artists),
      album: metadata.album ?? null,
      durationMs: metadata.durationMs ?? null,
      coverUrl: null,
      playable: 1,
      rawJson: null,
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    const existing = this.database.db
      .select()
      .from(schema.tracks)
      .where(eq(schema.tracks.id, trackId))
      .get();
    if (existing) {
      this.database.db
        .update(schema.tracks)
        .set({
          title: values.title,
          artistsJson: values.artistsJson,
          album: values.album,
          durationMs: values.durationMs,
          coverUrl: values.coverUrl,
          playable: 1,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.tracks.id, trackId))
        .run();
      return;
    }
    this.database.db.insert(schema.tracks).values(values).run();
  }

  private upsertLocalFile(
    id: string | undefined,
    trackId: string,
    rootId: string,
    file: ScannedFile,
    metadata: Awaited<ReturnType<typeof parseAudioMetadata>>,
    now: string,
  ): void {
    const values = {
      trackId,
      rootId,
      relativePath: file.relativePath,
      absolutePath: file.absolutePath,
      fileName: file.fileName,
      extension: file.extension,
      sizeBytes: file.sizeBytes,
      mtimeMs: file.mtimeMs,
      format: metadata.format ?? file.extension.toUpperCase(),
      bitrate: metadata.bitrate ?? null,
      sampleRate: metadata.sampleRate ?? null,
      channels: metadata.channels ?? null,
      coverCachePath: metadata.coverCachePath ?? null,
      missing: 0,
      lastSeenAt: now,
    };

    if (id) {
      this.database.db
        .update(schema.localFiles)
        .set(values)
        .where(eq(schema.localFiles.id, id))
        .run();
      return;
    }

    this.database.db
      .insert(schema.localFiles)
      .values({ id: randomUUID(), createdAt: now, ...values })
      .run();
  }

  private mapRoot(row: RootRow): LocalRootView {
    return {
      id: row.id,
      path: row.path,
      isDefault: row.isDefault === 1,
      enabled: row.enabled === 1,
      scanStatus: row.scanStatus,
      ...(row.lastScanAt ? { lastScanAt: row.lastScanAt } : {}),
      ...(row.errorMessage ? { errorMessage: row.errorMessage } : {}),
    };
  }

  private mapTrack(file: FileRow, track: typeof schema.tracks.$inferSelect): LocalTrackView {
    return {
      id: track.id,
      provider: 'local',
      providerTrackId: track.providerTrackId,
      title: track.title,
      artists: JSON.parse(track.artistsJson) as string[],
      ...(track.album ? { album: track.album } : {}),
      ...(track.durationMs ? { durationMs: track.durationMs } : {}),
      localFileId: file.id,
      rootId: file.rootId,
      hasCover: Boolean(file.coverCachePath),
      missing: file.missing === 1,
      fileName: file.fileName,
    };
  }
}
