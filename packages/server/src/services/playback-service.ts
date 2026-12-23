import { randomUUID } from 'node:crypto';
import { asc, desc, eq, ne } from 'drizzle-orm';
import { AppError, type PlayMode, type PlaybackTarget, type Track } from '@mmix/core';
import { schema, type DatabaseHandle } from '@mmix/database';
import { MI_DEFAULT_VOLUME } from '@mmix/device-miot';
import type { DeviceStatus } from '@mmix/device-sdk';
import type { LocalLibraryService } from '@mmix/local-library';
import type { NeteaseProvider } from '@mmix/provider-netease';
import type { AuthService } from './auth-service.js';
import type { DeviceService } from './device-service.js';
import type { LibraryService } from './library-service.js';
import type { MediaGateway } from './media-gateway.js';
import {
  IDLE_PLAY_RECONCILE_WINDOW_MS,
  MAX_FAILURES_BEFORE_IDLE,
  PENDING_RECONCILE_WINDOW_MS,
  QUICK_POLL_COUNT,
  QUICK_POLL_INTERVAL_MS,
  clearPendingPlayStatus,
  clearPendingSeek,
  createReconcileState,
  markPendingPlayStatus,
  markPendingSeek,
  mergeDeviceProgress,
  type PlayStatus,
  type ReconcileState,
} from './playback-reconcile.js';

type QueueRow = typeof schema.playbackQueues.$inferSelect;
type QueueItemRow = typeof schema.playbackQueueItems.$inferSelect;
type SessionRow = typeof schema.playbackSessions.$inferSelect;

export type QueueView = {
  id: string;
  title: string;
  sourceType: string;
  sourceId?: string;
  currentIndex: number;
  mode: PlayMode;
  revision: number;
  total: number;
};

export type QueueDetail = QueueView & {
  tracks: Track[];
};

export type SessionView = {
  id: string;
  revision: number;
  targetType: 'local' | 'device';
  deviceId?: string;
  state: string;
  positionMs: number;
  durationMs?: number;
  volume?: number;
  mode: PlayMode;
  speed?: number;
  queueId?: string;
  queueIndex?: number;
  trackId: string;
  errorCode?: string;
  errorMessage?: string;
};

export type PlaybackResponse = {
  session: SessionView;
  track: Track;
  queue: QueueView;
  mediaPath: string;
};

export type PlaybackStatus = {
  session: SessionView | null;
  track?: Track;
  queue?: QueueView;
};

export type PlayTracksInput = {
  tracks: Track[];
  sourceType: string;
  sourceId?: string;
  title: string;
  target: PlaybackTarget;
  startIndex?: number;
  mode?: PlayMode;
};

export class PlaybackService {
  private readonly reconcile = new Map<string, ReconcileState>();

  constructor(
    private readonly database: DatabaseHandle,
    private readonly provider: NeteaseProvider,
    private readonly auth: AuthService,
    private readonly library: LibraryService,
    private readonly mediaGateway: MediaGateway,
    private readonly devices: DeviceService,
    private readonly localLibrary: LocalLibraryService,
  ) {}

  async playTrack(
    trackId: string,
    target: PlaybackTarget,
    mode: PlayMode = 'order',
  ): Promise<PlaybackResponse> {
    const track = await this.library.getTrack(trackId);
    return this.playTracks({
      tracks: [track],
      sourceType: 'manual',
      title: track.title,
      target,
      mode,
    });
  }

  async playPlaylist(
    playlistId: string,
    target: PlaybackTarget,
    startIndex = 0,
    mode: PlayMode = 'order',
  ): Promise<PlaybackResponse> {
    const playlist = await this.library.getPlaylist(playlistId);
    const page = await this.library.getPlaylistTracks(playlistId, {
      offset: 0,
      limit: 2000,
    });

    if (page.items.length === 0) {
      throw new AppError('QUEUE_EMPTY', '歌单没有可播放歌曲', 409);
    }

    return this.playTracks({
      tracks: page.items,
      sourceType: 'netease-playlist',
      sourceId: playlist.id,
      title: playlist.name,
      target,
      startIndex,
      mode,
    });
  }

  async playTracks(input: PlayTracksInput): Promise<PlaybackResponse> {
    if (input.tracks.length === 0) {
      throw new AppError('QUEUE_EMPTY', '播放队列为空', 409);
    }

    const queue = this.createQueue(input);
    return this.playQueue(queue, input.target, input.startIndex ?? 0);
  }

  async status(): Promise<PlaybackStatus> {
    const session = this.database.db
      .select()
      .from(schema.playbackSessions)
      .where(ne(schema.playbackSessions.state, 'stopped'))
      .orderBy(desc(schema.playbackSessions.updatedAt))
      .get();

    if (!session) {
      return { session: null };
    }

    const track = await this.library.getTrack(session.trackId);
    const queue = session.queueId ? this.getQueueView(session.queueId) : undefined;

    return {
      session: this.mapSession(session),
      track,
      ...(queue ? { queue } : {}),
    };
  }

  async queue(sessionId: string): Promise<QueueDetail> {
    const session = this.getSessionRow(sessionId);
    if (!session.queueId) {
      throw new AppError('QUEUE_EMPTY', '当前会话没有播放队列', 404);
    }

    return this.getQueueDetail(session.queueId);
  }

  async queueDetail(queueId: string): Promise<QueueDetail> {
    return this.getQueueDetail(queueId);
  }

  pause(sessionId: string, revision: number): SessionView {
    const session = this.getSessionRow(sessionId);
    this.markPendingStatus(sessionId, 'paused', PENDING_RECONCILE_WINDOW_MS, null);
    this.dispatchDevice(session, 'pause');
    return this.updateSessionState(sessionId, revision, 'paused');
  }

  resume(sessionId: string, revision: number): SessionView {
    const session = this.getSessionRow(sessionId);
    this.markPendingStatus(sessionId, 'playing', IDLE_PLAY_RECONCILE_WINDOW_MS, null);
    this.dispatchDevice(session, 'resume');
    return this.updateSessionState(sessionId, revision, 'playing');
  }

  stop(sessionId: string, revision: number): SessionView {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    this.dispatchDevice(session, 'stop');
    this.reconcile.delete(sessionId);

    this.database.db
      .update(schema.playbackSessions)
      .set({
        state: 'stopped',
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    return this.mapSession({
      ...session,
      state: 'stopped',
      revision: revision + 1,
    });
  }

  async seek(sessionId: string, revision: number, positionMs: number): Promise<SessionView> {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    const position = Math.max(0, Math.round(positionMs));
    const isDevice = session.targetType === 'device' && Boolean(session.deviceId);

    if (isDevice) {
      markPendingSeek(this.getReconcileState(sessionId), position, Date.now());
    }

    const now = new Date().toISOString();
    this.database.db
      .update(schema.playbackSessions)
      .set({
        positionMs: position,
        revision: revision + 1,
        errorCode: null,
        errorMessage: null,
        updatedAt: now,
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    const optimistic = {
      ...session,
      positionMs: position,
      revision: revision + 1,
      errorCode: null,
      errorMessage: null,
      updatedAt: now,
    };

    if (isDevice && session.deviceId) {
      try {
        await this.devices.command(session.deviceId, 'seek', position);
        this.scheduleQuickPoll(sessionId, session.deviceId);
      } catch {
        try {
          await this.castDeviceAt(session, position);
          this.scheduleQuickPoll(sessionId, session.deviceId);
        } catch (fallbackError) {
          await this.recoverFromSeekFailure(session, fallbackError);
        }
      }
    }

    return this.mapSession(optimistic);
  }

  setVolume(sessionId: string, revision: number, volume: number): SessionView {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    const nextVolume = Math.min(100, Math.max(0, Math.round(volume)));
    this.dispatchDevice(session, 'volume', nextVolume);

    this.database.db
      .update(schema.playbackSessions)
      .set({
        volume: nextVolume,
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    return this.mapSession({ ...session, volume: nextVolume, revision: revision + 1 });
  }

  setSpeed(sessionId: string, revision: number, speed: number): SessionView {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    const nextSpeed = Math.min(2, Math.max(0.75, speed));
    this.dispatchDevice(session, 'speed', nextSpeed);

    this.database.db
      .update(schema.playbackSessions)
      .set({
        speed: nextSpeed,
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    return this.mapSession({ ...session, speed: nextSpeed, revision: revision + 1 });
  }

  setMode(sessionId: string, revision: number, mode: PlayMode): SessionView {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    const now = new Date().toISOString();

    if (session.queueId) {
      const queue = this.getQueueRow(session.queueId);
      this.database.db
        .update(schema.playbackQueues)
        .set({ mode, revision: queue.revision + 1, updatedAt: now })
        .where(eq(schema.playbackQueues.id, queue.id))
        .run();
    }

    this.database.db
      .update(schema.playbackSessions)
      .set({ mode, revision: revision + 1, updatedAt: now })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    if (session.targetType === 'device' && session.deviceId) {
      void this.devices.setMode(session.deviceId, mode).catch(() => undefined);
    }

    return this.mapSession({ ...session, mode, revision: revision + 1 });
  }

  progress(sessionId: string, revision: number, positionMs: number): void {
    const session = this.getSessionRow(sessionId);
    if (session.revision !== revision) {
      return;
    }

    this.database.db
      .update(schema.playbackSessions)
      .set({
        positionMs: Math.max(0, Math.round(positionMs)),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();
  }

  async switchTarget(
    sessionId: string,
    revision: number,
    target: PlaybackTarget,
    positionMs: number,
    volume?: number,
  ): Promise<PlaybackResponse> {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);
    this.reconcile.delete(sessionId);
    if (!session.queueId) {
      throw new AppError('QUEUE_EMPTY', '播放队列不存在', 409);
    }

    const queue = this.getQueueRow(session.queueId);
    const track = await this.library.getTrack(session.trackId);
    if (track.provider !== 'local') {
      this.auth.requireAccount();
    }

    if (session.targetType === 'device' && session.deviceId) {
      void this.devices.command(session.deviceId, 'stop').catch(() => undefined);
    }

    const token = await this.resolveStreamToken(sessionId, track);
    const mediaPath = `/media/${token}`;
    const position = Math.max(0, Math.round(positionMs));
    const nextVolume = Math.min(
      100,
      Math.max(0, Math.round(volume ?? session.volume ?? MI_DEFAULT_VOLUME)),
    );

    if (target.type === 'device') {
      await this.devices.playTrack(target.deviceId, {
        url: `${this.devices.mediaConfig().baseUrl}${mediaPath}`,
        title: track.title,
        artist: track.artists.join(' / '),
        album: track.album,
        coverUrl: track.coverUrl,
        durationMs: track.durationMs,
        positionMs: position,
        volume: nextVolume,
        mode: session.mode as PlayMode,
        speed: session.speed ?? 1,
      });
    }

    const now = new Date().toISOString();
    this.database.db
      .update(schema.playbackSessions)
      .set({
        targetType: target.type,
        deviceId: target.type === 'device' ? target.deviceId : null,
        castGrantId: token,
        state: 'playing',
        positionMs: position,
        volume: nextVolume,
        revision: revision + 1,
        updatedAt: now,
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    return {
      session: this.mapSession(this.getSessionRow(sessionId)),
      track,
      queue: this.getQueueView(queue.id),
      mediaPath,
    };
  }

  async next(sessionId: string, revision: number): Promise<PlaybackResponse | null> {
    return this.advance(sessionId, revision, 'next');
  }

  async previous(sessionId: string, revision: number): Promise<PlaybackResponse | null> {
    return this.advance(sessionId, revision, 'previous');
  }

  async ended(sessionId: string, revision: number): Promise<PlaybackResponse | null> {
    return this.advance(sessionId, revision, 'ended');
  }

  private async advance(
    sessionId: string,
    revision: number,
    direction: 'next' | 'previous' | 'ended',
  ): Promise<PlaybackResponse | null> {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);

    if (!session.queueId) {
      this.stop(sessionId, revision);
      return null;
    }

    this.reconcile.delete(sessionId);
    const queue = this.getQueueRow(session.queueId);
    const items = this.getQueueItems(queue.id);
    const nextIndex = computeNextIndex(
      session.queueIndex ?? queue.currentIndex,
      items.length,
      queue.mode as PlayMode,
      direction,
    );

    const now = new Date().toISOString();
    this.database.db
      .update(schema.playbackSessions)
      .set({ state: 'stopped', updatedAt: now })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    if (nextIndex === null) {
      return null;
    }

    this.database.db
      .update(schema.playbackQueues)
      .set({
        currentIndex: nextIndex,
        revision: queue.revision + 1,
        updatedAt: now,
      })
      .where(eq(schema.playbackQueues.id, queue.id))
      .run();

    const target: PlaybackTarget =
      session.targetType === 'device' && session.deviceId
        ? { type: 'device', deviceId: session.deviceId }
        : { type: 'local' };

    return this.playQueue(
      { ...queue, currentIndex: nextIndex, revision: queue.revision + 1 },
      target,
      nextIndex,
      session.volume ?? undefined,
    );
  }

  private async playQueue(
    queue: QueueRow,
    target: PlaybackTarget,
    index: number,
    volume?: number,
  ): Promise<PlaybackResponse> {
    const items = this.getQueueItems(queue.id);
    if (items.length === 0) {
      throw new AppError('QUEUE_EMPTY', '播放队列为空', 409);
    }

    const safeIndex = Math.min(Math.max(0, index), items.length - 1);
    const item = items[safeIndex];
    if (!item) {
      throw new AppError('QUEUE_EMPTY', '播放队列为空', 409);
    }

    const track = await this.library.getTrack(item.trackId);
    if (track.provider !== 'local') {
      this.auth.requireAccount();
    }

    const sessionId = randomUUID();
    const now = new Date().toISOString();
    const sessionRevision = queue.revision;

    this.database.db
      .insert(schema.playbackSessions)
      .values({
        id: sessionId,
        revision: sessionRevision,
        targetType: target.type,
        deviceId: target.type === 'device' ? target.deviceId : null,
        queueId: queue.id,
        queueIndex: safeIndex,
        trackId: track.id,
        state: 'preparing',
        positionMs: 0,
        durationMs: track.durationMs ?? null,
        volume: target.type === 'device' ? (volume ?? MI_DEFAULT_VOLUME) : 60,
        mode: queue.mode,
        speed: 1,
        castGrantId: null,
        errorCode: null,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    try {
      const token = await this.resolveStreamToken(sessionId, track);
      const mediaPath = `/media/${token}`;

      if (target.type === 'device') {
        await this.devices.playTrack(target.deviceId, {
          url: `${this.devices.mediaConfig().baseUrl}${mediaPath}`,
          title: track.title,
          artist: track.artists.join(' / '),
          album: track.album,
          coverUrl: track.coverUrl,
          durationMs: track.durationMs,
          volume: volume ?? MI_DEFAULT_VOLUME,
          mode: queue.mode as PlayMode,
          speed: 1,
        });
      }

      this.database.db
        .update(schema.playbackSessions)
        .set({
          state: 'playing',
          castGrantId: token,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.playbackSessions.id, sessionId))
        .run();

      const sessionRow = this.getSessionRow(sessionId);

      return {
        session: this.mapSession(sessionRow),
        track,
        queue: this.getQueueView(queue.id),
        mediaPath: `/media/${token}`,
      };
    } catch (error) {
      this.database.db
        .update(schema.playbackSessions)
        .set({
          state: 'error',
          errorCode: error instanceof AppError ? error.code : 'CAST_FAILED',
          errorMessage: error instanceof Error ? error.message : '播放失败',
          updatedAt: new Date().toISOString(),
        })
        .where(eq(schema.playbackSessions.id, sessionId))
        .run();
      throw error;
    }
  }

  private createQueue(input: PlayTracksInput): QueueRow {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.database.db
      .insert(schema.playbackQueues)
      .values({
        id,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        title: input.title,
        currentIndex: input.startIndex ?? 0,
        mode: input.mode ?? 'order',
        revision: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    this.database.db
      .insert(schema.playbackQueueItems)
      .values(
        input.tracks.map((track, position) => ({
          queueId: id,
          position,
          trackId: track.id,
        })),
      )
      .run();

    return this.getQueueRow(id);
  }

  private getQueueRow(queueId: string): QueueRow {
    const row = this.database.db
      .select()
      .from(schema.playbackQueues)
      .where(eq(schema.playbackQueues.id, queueId))
      .get();

    if (!row) {
      throw new AppError('QUEUE_EMPTY', '播放队列不存在', 404);
    }

    return row;
  }

  private getQueueItems(queueId: string): QueueItemRow[] {
    return this.database.db
      .select()
      .from(schema.playbackQueueItems)
      .where(eq(schema.playbackQueueItems.queueId, queueId))
      .orderBy(asc(schema.playbackQueueItems.position))
      .all();
  }

  private getQueueView(queueId: string): QueueView {
    const queue = this.getQueueRow(queueId);
    const items = this.getQueueItems(queueId);

    return {
      id: queue.id,
      title: queue.title,
      sourceType: queue.sourceType,
      ...(queue.sourceId ? { sourceId: queue.sourceId } : {}),
      currentIndex: queue.currentIndex,
      mode: queue.mode as PlayMode,
      revision: queue.revision,
      total: items.length,
    };
  }

  private async getQueueDetail(queueId: string): Promise<QueueDetail> {
    const view = this.getQueueView(queueId);
    const items = this.getQueueItems(queueId);
    const tracks = await this.library.getTracks(items.map((item) => item.trackId));
    return { ...view, tracks };
  }

  private getSessionRow(sessionId: string): SessionRow {
    const row = this.database.db
      .select()
      .from(schema.playbackSessions)
      .where(eq(schema.playbackSessions.id, sessionId))
      .get();

    if (!row) {
      throw new AppError('SESSION_CONFLICT', '播放会话不存在', 404);
    }

    return row;
  }

  private updateSessionState(
    sessionId: string,
    revision: number,
    state: 'playing' | 'paused',
  ): SessionView {
    const session = this.getSessionRow(sessionId);
    this.assertRevision(session, revision);

    this.database.db
      .update(schema.playbackSessions)
      .set({
        state,
        revision: revision + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();

    return this.mapSession({ ...session, state, revision: revision + 1 });
  }

  private async resolveStreamToken(sessionId: string, track: Track): Promise<string> {
    if (track.provider === 'local') {
      const record = this.localLibrary.getLocalFile(track.id);
      if (!record) {
        throw new AppError('LOCAL_FILE_MISSING', '本地文件不存在或已被移除', 404);
      }
      return this.mediaGateway.createLocalGrant({
        sessionId,
        trackId: track.id,
        localFileId: record.id,
      });
    }

    const stream = await this.provider.resolveStream(track.providerTrackId, {
      quality: 'standard',
    });
    return this.mediaGateway.createGrant({ sessionId, trackId: track.id, stream });
  }

  private async castDeviceAt(session: SessionRow, positionMs: number): Promise<void> {
    if (session.targetType !== 'device' || !session.deviceId) {
      return;
    }
    if (!session.castGrantId) {
      throw new AppError('CAST_FAILED', '媒体授权已失效，请重新投放', 409);
    }

    const track = await this.library.getTrack(session.trackId);
    await this.devices.playTrack(session.deviceId, {
      url: `${this.devices.mediaConfig().baseUrl}/media/${session.castGrantId}`,
      title: track.title,
      artist: track.artists.join(' / '),
      album: track.album,
      coverUrl: track.coverUrl,
      durationMs: track.durationMs,
      positionMs,
      volume: session.volume ?? MI_DEFAULT_VOLUME,
      mode: session.mode as PlayMode,
      speed: session.speed ?? 1,
    });
  }

  async syncDeviceStatus(
    sessionId: string,
  ): Promise<{ session: SessionView | null; device: DeviceStatus | null }> {
    const session = this.getSessionRow(sessionId);
    if (session.targetType !== 'device' || !session.deviceId) {
      return { session: this.mapSession(session), device: null };
    }

    const device = await this.devices.status(session.deviceId);
    if (device.state === 'error' || !device.online) {
      this.recordDeviceFailure(sessionId);
      return { session: this.mapSession(this.getSessionRow(sessionId)), device };
    }

    const updated = this.applyDeviceStatus(session, device);
    return { session: this.mapSession(updated), device };
  }

  private getReconcileState(sessionId: string): ReconcileState {
    let state = this.reconcile.get(sessionId);
    if (!state) {
      state = createReconcileState();
      this.reconcile.set(sessionId, state);
    }
    return state;
  }

  private markPendingStatus(
    sessionId: string,
    status: 'playing' | 'paused',
    windowMs: number,
    switchFromAudioId: string | null,
  ): void {
    markPendingPlayStatus(
      this.getReconcileState(sessionId),
      status,
      windowMs,
      switchFromAudioId,
      Date.now(),
    );
  }

  private scheduleQuickPoll(sessionId: string, deviceId: string): void {
    void this.runQuickPoll(sessionId, deviceId).catch(() => undefined);
  }

  private async runQuickPoll(sessionId: string, deviceId: string): Promise<void> {
    for (let attempt = 0; attempt < QUICK_POLL_COUNT; attempt += 1) {
      await delay(QUICK_POLL_INTERVAL_MS);
      try {
        if (await this.refreshDeviceStatus(sessionId, deviceId)) {
          return;
        }
      } catch {
        return;
      }
    }
  }

  private async refreshDeviceStatus(sessionId: string, deviceId: string): Promise<boolean> {
    const session = this.getSessionRow(sessionId);
    if (session.targetType !== 'device' || session.deviceId !== deviceId) {
      return true;
    }
    if (session.state === 'stopped') {
      return true;
    }

    let device: DeviceStatus;
    try {
      device = await this.devices.status(deviceId);
    } catch {
      return this.recordDeviceFailure(sessionId);
    }

    if (device.state === 'error' || !device.online) {
      return this.recordDeviceFailure(sessionId);
    }

    this.applyDeviceStatus(session, device);
    return true;
  }

  private recordDeviceFailure(sessionId: string): boolean {
    const state = this.getReconcileState(sessionId);
    state.consecutiveFailures += 1;
    if (state.consecutiveFailures < MAX_FAILURES_BEFORE_IDLE) {
      return false;
    }

    clearPendingSeek(state);
    clearPendingPlayStatus(state);
    this.database.db
      .update(schema.playbackSessions)
      .set({ state: 'stopped', errorCode: 'DEVICE_OFFLINE', updatedAt: new Date().toISOString() })
      .where(eq(schema.playbackSessions.id, sessionId))
      .run();
    return true;
  }

  private applyDeviceStatus(session: SessionRow, device: DeviceStatus): SessionRow {
    const state = this.getReconcileState(session.id);
    state.consecutiveFailures = 0;

    const merged = mergeDeviceProgress(
      state,
      {
        localPosition: session.positionMs,
        localDuration: session.durationMs ?? 0,
        serverPosition: device.positionMs ?? null,
        serverDuration: device.durationMs ?? null,
        serverStatus: toPlayStatus(device.state),
        serverAudioId: device.audioId ?? null,
      },
      Date.now(),
    );

    const nextState = merged.status === 'idle' ? session.state : merged.status;
    const durationMs =
      device.durationMs !== undefined && device.durationMs > 0
        ? device.durationMs
        : session.durationMs;
    const updatedAt = new Date().toISOString();

    this.database.db
      .update(schema.playbackSessions)
      .set({
        positionMs: merged.positionMs,
        durationMs,
        state: nextState,
        updatedAt,
      })
      .where(eq(schema.playbackSessions.id, session.id))
      .run();

    return {
      ...session,
      positionMs: merged.positionMs,
      durationMs,
      state: nextState,
      updatedAt,
    };
  }

  private async recoverFromSeekFailure(session: SessionRow, error: unknown): Promise<never> {
    const state = this.getReconcileState(session.id);
    const message = error instanceof Error ? error.message : '进度调整失败';
    clearPendingSeek(state);

    let realPosition = session.positionMs;
    let nextState = session.state;
    if (session.deviceId) {
      try {
        const device = await this.devices.status(session.deviceId);
        if (device.state !== 'error' && device.online) {
          state.consecutiveFailures = 0;
          const merged = mergeDeviceProgress(
            state,
            {
              localPosition: session.positionMs,
              localDuration: session.durationMs ?? 0,
              serverPosition: device.positionMs ?? null,
              serverDuration: device.durationMs ?? null,
              serverStatus: toPlayStatus(device.state),
              serverAudioId: device.audioId ?? null,
            },
            Date.now(),
          );
          realPosition = merged.positionMs;
          if (merged.status !== 'idle') {
            nextState = merged.status;
          }
        }
      } catch {
        /* 回读失败时回退到 seek 前的本地位置 */
      }
    }

    this.database.db
      .update(schema.playbackSessions)
      .set({
        positionMs: realPosition,
        state: nextState,
        revision: session.revision,
        errorCode: 'SEEK_FAILED',
        errorMessage: message,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(schema.playbackSessions.id, session.id))
      .run();

    throw new AppError('SEEK_FAILED', `进度调整失败：${message}`, 502);
  }

  private dispatchDevice(
    session: SessionRow,
    command: 'pause' | 'resume' | 'stop' | 'seek' | 'volume' | 'speed',
    value?: number,
  ): void {
    if (session.targetType !== 'device' || !session.deviceId) {
      return;
    }
    void this.devices.command(session.deviceId, command, value).catch(() => undefined);
  }

  private assertRevision(session: SessionRow, revision: number): void {
    if (session.revision !== revision) {
      throw new AppError('SESSION_CONFLICT', '播放会话已更新，请刷新状态', 409);
    }
  }

  private mapSession(row: SessionRow): SessionView {
    return {
      id: row.id,
      revision: row.revision,
      targetType: row.targetType as 'local' | 'device',
      ...(row.deviceId ? { deviceId: row.deviceId } : {}),
      state: row.state,
      positionMs: row.positionMs,
      ...(row.durationMs === null ? {} : { durationMs: row.durationMs }),
      ...(row.volume === null ? {} : { volume: row.volume }),
      mode: (row.mode ?? 'order') as PlayMode,
      ...(row.speed === null ? {} : { speed: row.speed }),
      ...(row.queueId ? { queueId: row.queueId } : {}),
      ...(row.queueIndex === null ? {} : { queueIndex: row.queueIndex }),
      trackId: row.trackId,
      ...(row.errorCode ? { errorCode: row.errorCode } : {}),
      ...(row.errorMessage ? { errorMessage: row.errorMessage } : {}),
    };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

function toPlayStatus(state: DeviceStatus['state']): PlayStatus {
  if (state === 'playing') {
    return 'playing';
  }
  if (state === 'paused') {
    return 'paused';
  }
  return 'idle';
}

export function computeNextIndex(
  currentIndex: number,
  total: number,
  mode: PlayMode,
  direction: 'next' | 'previous' | 'ended',
): number | null {
  if (total <= 0) {
    return null;
  }

  if (direction === 'ended' && mode === 'single') {
    return currentIndex;
  }

  if (mode === 'random') {
    if (total === 1) {
      return 0;
    }
    let next = Math.floor(Math.random() * total);
    if (next === currentIndex) {
      next = (next + 1) % total;
    }
    return next;
  }

  if (direction === 'previous') {
    if (currentIndex > 0) {
      return currentIndex - 1;
    }
    return mode === 'loop' ? total - 1 : null;
  }

  if (currentIndex < total - 1) {
    return currentIndex + 1;
  }

  return mode === 'loop' ? 0 : null;
}
