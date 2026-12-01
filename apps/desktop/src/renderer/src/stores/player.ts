import { defineStore } from 'pinia';
import { useDeviceStore } from './device';
import {
  endedTrack,
  getDeviceStatus,
  getLyrics,
  getQueue,
  mediaUrl,
  nextTrack,
  pausePlayer,
  playPlaylist,
  playQueueAt,
  playTrack,
  playTrackList,
  previousTrack,
  resumePlayer,
  seekPlayer,
  sendProgress,
  setPlayerMode,
  setPlayerSpeed,
  setPlayerVolume,
  stopPlayer,
  switchPlayerTarget,
  type PlayMode,
  type PlaybackResponse,
  type PlaybackSession,
  type PlaybackTarget,
  type QueueView,
  type Track,
} from '../services/api';
import { findLyricIndex, parseLyrics, type LyricLine } from '../utils/lyrics';

let audio: HTMLAudioElement | null = null;
let lastProgressAt = 0;
let requestGeneration = 0;
let lyricsGeneration = 0;
let deviceSyncTimer: number | undefined;
let deviceTickerTimer: number | undefined;
let deviceClock: { positionMs: number; at: number; speed: number } | null = null;
let devicePositionSyncLockUntil = 0;
let deviceVolumeSyncLockUntil = 0;
let deviceStateSyncLockUntil = 0;
let deviceSeekTarget: { positionMs: number; expiresAt: number } | null = null;

type PlayerState = {
  target: PlaybackTarget;
  session: PlaybackSession | null;
  track: Track | null;
  queue: QueueView | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  localVolume: number | null;
  isSeeking: boolean;
  muted: boolean;
  speed: number;
  mode: PlayMode;
  loading: boolean;
  error: string | null;
  lyrics: LyricLine[];
  lyricsLoading: boolean;
  lyricsError: string | null;
  nowPlayingOpen: boolean;
  queueOpen: boolean;
  queueTracks: Track[];
  queueLoading: boolean;
};

const MODE_STORAGE_KEY = 'mmix.playMode';
const PLAY_MODES: PlayMode[] = ['order', 'loop', 'random', 'single'];

function isPlayMode(value: string | null): value is PlayMode {
  return PLAY_MODES.includes(value as PlayMode);
}

function readStoredMode(): PlayMode {
  try {
    const value = localStorage.getItem(MODE_STORAGE_KEY);
    return isPlayMode(value) ? value : 'order';
  } catch {
    return 'order';
  }
}

function persistMode(mode: PlayMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    /* storage may be unavailable */
  }
}

function isPlaybackResponse(
  value: PlaybackResponse | { session: null },
): value is PlaybackResponse {
  return 'mediaPath' in value;
}

export const usePlayerStore = defineStore('player', {
  state: (): PlayerState => ({
    target: { type: 'local' },
    session: null,
    track: null,
    queue: null,
    playing: false,
    positionMs: 0,
    durationMs: 0,
    volume: 60,
    localVolume: null,
    isSeeking: false,
    muted: false,
    speed: 1,
    mode: readStoredMode(),
    loading: false,
    error: null,
    lyrics: [],
    lyricsLoading: false,
    lyricsError: null,
    nowPlayingOpen: false,
    queueOpen: false,
    queueTracks: [],
    queueLoading: false,
  }),

  getters: {
    progress: (state): number =>
      state.durationMs > 0 ? (state.positionMs / state.durationMs) * 100 : 0,
    canControl: (state): boolean => Boolean(state.session),
    currentLyricIndex: (state): number => findLyricIndex(state.lyrics, state.positionMs),
    queueSourceLabel: (state): string => {
      const labels: Record<string, string> = {
        'netease-playlist': '网易云',
        tracks: '搜索',
        search: '搜索',
        manual: '单曲',
        local: '本地',
        queue: '播放列表',
      };
      return labels[state.queue?.sourceType ?? ''] ?? '播放列表';
    },
  },

  actions: {
    setTarget(target: PlaybackTarget): void {
      this.target = target;
    },

    stopDeviceSync(): void {
      if (deviceSyncTimer !== undefined) {
        window.clearInterval(deviceSyncTimer);
        deviceSyncTimer = undefined;
      }
      if (deviceTickerTimer !== undefined) {
        window.clearInterval(deviceTickerTimer);
        deviceTickerTimer = undefined;
      }
      deviceClock = null;
    },

    anchorDeviceClock(positionMs: number): void {
      deviceClock = {
        positionMs,
        at: Date.now(),
        speed: this.speed || 1,
      };
      this.positionMs = positionMs;
    },

    startDeviceSync(sessionId: string, deviceId: string): void {
      this.stopDeviceSync();
      this.anchorDeviceClock(this.positionMs);
      deviceTickerTimer = window.setInterval(() => {
        if (!deviceClock || this.isSeeking || !this.playing) {
          return;
        }
        const elapsed = Date.now() - deviceClock.at;
        this.positionMs = deviceClock.positionMs + elapsed * deviceClock.speed;
      }, 250);

      deviceSyncTimer = window.setInterval(() => {
        if (this.session?.id !== sessionId || this.session.targetType !== 'device') {
          this.stopDeviceSync();
          return;
        }
        void getDeviceStatus(deviceId)
          .then((status) => {
            if (this.session?.id !== sessionId) {
              return;
            }
            const wasPlaying = this.playing;
            if (!this.isSeeking && status.positionMs !== undefined) {
              if (status.state === 'paused' && !deviceSeekTarget) {
                if (wasPlaying) {
                  this.anchorDeviceClock(status.positionMs);
                }
              } else {
                const predicted = deviceClock
                  ? deviceClock.positionMs + (Date.now() - deviceClock.at) * deviceClock.speed
                  : this.positionMs;
                const drifted = Math.abs(status.positionMs - predicted) > 5000;
                let acceptPosition = drifted || Date.now() >= devicePositionSyncLockUntil;

                if (deviceSeekTarget) {
                  const reachedTarget =
                    Math.abs(status.positionMs - deviceSeekTarget.positionMs) < 5000;
                  if (reachedTarget || Date.now() > deviceSeekTarget.expiresAt) {
                    deviceSeekTarget = null;
                    devicePositionSyncLockUntil = 0;
                    acceptPosition = true;
                  } else {
                    acceptPosition = false;
                  }
                }
                if (acceptPosition) {
                  this.anchorDeviceClock(status.positionMs);
                }
              }
            }
            if (status.durationMs !== undefined && status.durationMs > 0) {
              this.durationMs = status.durationMs;
            }
            if (status.volume !== undefined && Date.now() >= deviceVolumeSyncLockUntil) {
              this.volume = status.volume;
            }
            if (Date.now() >= deviceStateSyncLockUntil) {
              this.playing = status.state === 'playing';
            }
          })
          .catch(() => undefined);
      }, 2000);
    },

    async switchTarget(target: PlaybackTarget): Promise<void> {
      if (!this.session) {
        return;
      }

      const session = this.session;
      const generation = ++requestGeneration;
      const deviceStore = useDeviceStore();
      let nextVolume: number | undefined;

      if (target.type === 'device') {
        if (session.targetType !== 'device' && this.localVolume === null) {
          this.localVolume = this.volume;
        }
        nextVolume = deviceStore.deviceVolume;
        this.volume = nextVolume;
      } else {
        nextVolume = this.localVolume ?? this.volume;
        deviceStore.setVolume(this.volume);
        this.volume = nextVolume;
      }

      this.loading = true;
      this.error = null;

      try {
        if (session.targetType === 'local') {
          audio?.pause();
        }

        const response = await switchPlayerTarget(
          session.id,
          session.revision,
          target,
          this.positionMs,
          nextVolume,
        );
        if (generation !== requestGeneration) {
          return;
        }
        this.target = target;
        await this.applyResponse(response, generation);
      } catch (error) {
        if (generation === requestGeneration) {
          this.error = error instanceof Error ? error.message : String(error);
        }
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    ensureAudio(): HTMLAudioElement {
      if (audio) {
        return audio;
      }

      audio = new Audio();
      audio.preload = 'auto';

      audio.addEventListener('timeupdate', () => {
        if (!audio) {
          return;
        }

        this.positionMs = audio.currentTime * 1000;
        if (this.durationMs === 0 && Number.isFinite(audio.duration)) {
          this.durationMs = audio.duration * 1000;
        }

        if (this.session && Date.now() - lastProgressAt > 2000) {
          lastProgressAt = Date.now();
          void sendProgress(this.session.id, this.session.revision, this.positionMs).catch(() => {
            /* progress is best-effort */
          });
        }
      });

      audio.addEventListener('loadedmetadata', () => {
        if (audio && Number.isFinite(audio.duration)) {
          this.durationMs = audio.duration * 1000;
        }
      });

      audio.addEventListener('play', () => {
        this.playing = true;
      });

      audio.addEventListener('pause', () => {
        this.playing = false;
      });

      audio.addEventListener('ended', () => {
        void this.handleEnded();
      });

      audio.addEventListener('error', () => {
        this.error = '音频播放失败，可能是媒体地址已过期';
        this.playing = false;
      });

      return audio;
    },

    async applyResponse(response: PlaybackResponse, generation = requestGeneration): Promise<void> {
      if (generation !== requestGeneration) {
        return;
      }

      const isNewSession = !this.session || this.session.id !== response.session.id;
      if (isNewSession && response.session.targetType === 'local') {
        this.localVolume = this.volume;
      }

      this.session = response.session;
      this.track = response.track;
      this.queue = response.queue;
      this.mode = response.session.mode;
      persistMode(this.mode);
      this.queueTracks = [];
      this.speed = response.session.speed ?? 1;
      this.volume = response.session.volume ?? 60;
      this.positionMs = response.session.positionMs ?? this.positionMs ?? 0;
      this.durationMs = response.track.durationMs ?? response.session.durationMs ?? 0;
      this.error = null;

      if (response.session.targetType === 'device') {
        const element = this.ensureAudio();
        element.pause();
        element.removeAttribute('src');
        element.load();
        this.playing = true;
        this.positionMs = response.session.positionMs ?? this.positionMs ?? 0;
        if (response.session.deviceId) {
          this.startDeviceSync(response.session.id, response.session.deviceId);
        }
        if (response.track.provider !== 'local') {
          void this.loadLyrics(response.track.id);
        } else {
          this.lyrics = [];
          this.lyricsError = null;
          this.lyricsLoading = false;
        }
        if (this.queueOpen) {
          void this.loadQueue();
        }
        return;
      }

      this.stopDeviceSync();
      const element = this.ensureAudio();
      element.pause();
      const source = await mediaUrl(response.mediaPath);
      if (generation !== requestGeneration) {
        return;
      }

      element.src = source;
      if (this.positionMs > 0) {
        element.currentTime = this.positionMs / 1000;
      }
      element.volume = this.muted ? 0 : this.volume / 100;
      element.playbackRate = this.speed;
      lastProgressAt = 0;

      try {
        await element.play();
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        throw error;
      }

      if (generation !== requestGeneration) {
        return;
      }

      this.playing = true;
      if (response.track.provider !== 'local') {
        void this.loadLyrics(response.track.id);
      } else {
        this.lyrics = [];
        this.lyricsError = null;
        this.lyricsLoading = false;
      }
      if (this.queueOpen) {
        void this.loadQueue();
      }
    },

    async playTrack(trackId: string): Promise<void> {
      const generation = ++requestGeneration;
      this.loading = true;
      this.error = null;

      try {
        const response = await playTrack(trackId, this.target, this.mode);
        if (generation !== requestGeneration) {
          return;
        }
        await this.applyResponse(response, generation);
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        console.error('[player] playTrack failed', error);
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async playPlaylist(playlistId: string, startIndex = 0): Promise<void> {
      const generation = ++requestGeneration;
      this.loading = true;
      this.error = null;

      try {
        const response = await playPlaylist(playlistId, this.target, startIndex, this.mode);
        if (generation !== requestGeneration) {
          return;
        }
        await this.applyResponse(response, generation);
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async playTrackList(trackIds: string[], title: string, startIndex = 0): Promise<void> {
      const generation = ++requestGeneration;
      this.loading = true;
      this.error = null;

      try {
        const response = await playTrackList(trackIds, title, this.target, startIndex, this.mode);
        if (generation !== requestGeneration) {
          return;
        }
        await this.applyResponse(response, generation);
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async toggle(): Promise<void> {
      if (!this.session) {
        return;
      }

      const generation = ++requestGeneration;
      const isDevice = this.session.targetType === 'device';

      try {
        if (this.playing) {
          const response = await pausePlayer(this.session.id, this.session.revision);
          if (generation !== requestGeneration) {
            return;
          }
          this.session = response.session;
          if (isDevice) {
            this.anchorDeviceClock(this.positionMs);
            this.playing = false;
            deviceStateSyncLockUntil = Date.now() + 3000;
          } else {
            audio?.pause();
          }
        } else {
          const response = await resumePlayer(this.session.id, this.session.revision);
          if (generation !== requestGeneration) {
            return;
          }
          this.session = response.session;
          if (isDevice) {
            this.anchorDeviceClock(this.positionMs);
            this.playing = true;
            deviceStateSyncLockUntil = Date.now() + 3000;
          } else {
            await audio?.play();
          }
        }
      } catch (error) {
        if (generation === requestGeneration) {
          this.error = error instanceof Error ? error.message : String(error);
        }
      }
    },

    async next(): Promise<void> {
      if (!this.session) {
        return;
      }

      const generation = ++requestGeneration;
      this.loading = true;

      try {
        const response = await nextTrack(this.session.id, this.session.revision);
        if (generation !== requestGeneration) {
          return;
        }
        if (isPlaybackResponse(response)) {
          await this.applyResponse(response, generation);
        } else {
          this.clear();
        }
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async previous(): Promise<void> {
      if (!this.session) {
        return;
      }

      const generation = ++requestGeneration;
      this.loading = true;

      try {
        const response = await previousTrack(this.session.id, this.session.revision);
        if (generation !== requestGeneration) {
          return;
        }
        if (isPlaybackResponse(response)) {
          await this.applyResponse(response, generation);
        } else {
          this.clear();
        }
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async handleEnded(): Promise<void> {
      if (!this.session) {
        return;
      }

      const generation = ++requestGeneration;

      try {
        const response = await endedTrack(this.session.id, this.session.revision);
        if (generation !== requestGeneration) {
          return;
        }
        if (isPlaybackResponse(response)) {
          await this.applyResponse(response, generation);
        } else {
          this.clear();
        }
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    beginSeekDraft(positionMs: number): void {
      this.isSeeking = true;
      this.positionMs = Math.max(0, Math.round(positionMs));
    },

    async seek(positionMs: number): Promise<void> {
      if (!this.session) {
        return;
      }

      const position = Math.max(0, Math.min(positionMs, this.durationMs || positionMs));
      if (audio && this.session.targetType !== 'device') {
        audio.currentTime = position / 1000;
      }
      this.positionMs = position;
      devicePositionSyncLockUntil = Date.now() + 6000;
      deviceSeekTarget = { positionMs: position, expiresAt: Date.now() + 20_000 };

      try {
        const response = await seekPlayer(this.session.id, this.session.revision, position);
        this.session = response.session;
        if (this.session.targetType === 'device') {
          this.anchorDeviceClock(position);
        }
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.isSeeking = false;
      }
    },

    toggleMute(): void {
      this.muted = !this.muted;
      if (audio && this.session?.targetType !== 'device') {
        audio.volume = this.muted ? 0 : this.volume / 100;
      }
    },

    setVolumeLocal(volume: number): void {
      this.volume = Math.min(100, Math.max(0, Math.round(volume)));
      this.muted = this.volume === 0;
      deviceVolumeSyncLockUntil = Date.now() + 8000;
      if (this.session?.targetType === 'device') {
        useDeviceStore().setVolume(this.volume);
      } else {
        this.localVolume = this.volume;
      }
      if (audio && this.session?.targetType !== 'device') {
        audio.volume = this.muted ? 0 : this.volume / 100;
      }
    },

    async commitVolume(): Promise<void> {
      if (!this.session) {
        return;
      }

      try {
        const response = await setPlayerVolume(this.session.id, this.session.revision, this.volume);
        this.session = response.session;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    async setVolume(volume: number): Promise<void> {
      this.setVolumeLocal(volume);
      await this.commitVolume();
    },

    async setSpeed(speed: number): Promise<void> {
      this.speed = Math.min(2, Math.max(0.75, speed));
      if (audio && this.session?.targetType !== 'device') {
        audio.playbackRate = this.speed;
      }

      if (!this.session) {
        return;
      }

      try {
        const response = await setPlayerSpeed(this.session.id, this.session.revision, this.speed);
        this.session = response.session;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    async setMode(mode: PlayMode): Promise<void> {
      this.mode = mode;
      persistMode(mode);

      if (!this.session) {
        return;
      }

      try {
        const response = await setPlayerMode(this.session.id, this.session.revision, mode);
        this.session = response.session;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },

    async cycleMode(): Promise<void> {
      const index = PLAY_MODES.indexOf(this.mode);
      await this.setMode(PLAY_MODES[(index + 1) % PLAY_MODES.length] ?? 'order');
    },

    async loadQueue(): Promise<void> {
      if (!this.session?.queueId) {
        this.queueTracks = [];
        return;
      }

      this.queueLoading = true;
      try {
        const { queue } = await getQueue(this.session.id);
        this.queueTracks = queue.tracks;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.queueLoading = false;
      }
    },

    toggleQueue(): void {
      this.queueOpen = !this.queueOpen;
      if (this.queueOpen) {
        void this.loadQueue();
      }
    },

    closeQueue(): void {
      this.queueOpen = false;
    },

    async playQueueIndex(index: number): Promise<void> {
      if (!this.queue?.id) {
        return;
      }

      const generation = ++requestGeneration;
      this.loading = true;

      try {
        const response = await playQueueAt(this.queue.id, index, this.target, this.mode);
        if (generation !== requestGeneration) {
          return;
        }
        await this.applyResponse(response, generation);
      } catch (error) {
        if (generation !== requestGeneration) {
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === requestGeneration) {
          this.loading = false;
        }
      }
    },

    async stop(): Promise<void> {
      if (!this.session) {
        return;
      }

      try {
        await stopPlayer(this.session.id, this.session.revision);
      } finally {
        this.clear();
      }
    },

    async loadLyrics(trackId: string): Promise<void> {
      const generation = ++lyricsGeneration;
      this.lyrics = [];
      this.lyricsLoading = true;
      this.lyricsError = null;

      try {
        const result = await getLyrics(trackId);
        if (generation !== lyricsGeneration) {
          return;
        }

        this.lyrics = result ? parseLyrics(result.original, result.translated) : [];
      } catch (error) {
        if (generation !== lyricsGeneration) {
          return;
        }
        this.lyrics = [];
        this.lyricsError = error instanceof Error ? error.message : String(error);
      } finally {
        if (generation === lyricsGeneration) {
          this.lyricsLoading = false;
        }
      }
    },

    toggleNowPlaying(): void {
      this.nowPlayingOpen = !this.nowPlayingOpen;
    },

    openNowPlaying(): void {
      this.nowPlayingOpen = true;
    },

    closeNowPlaying(): void {
      this.nowPlayingOpen = false;
    },

    seekToLyric(index: number): void {
      const line = this.lyrics[index];
      if (line && line.timeMs >= 0) {
        void this.seek(line.timeMs);
      }
    },

    dismissError(): void {
      this.error = null;
    },

    clear(): void {
      requestGeneration += 1;
      lyricsGeneration += 1;
      this.stopDeviceSync();
      audio?.pause();
      if (audio) {
        audio.removeAttribute('src');
        audio.load();
      }
      this.session = null;
      this.track = null;
      this.queue = null;
      this.playing = false;
      this.positionMs = 0;
      this.durationMs = 0;
      this.lyrics = [];
      this.lyricsLoading = false;
      this.lyricsError = null;
      this.nowPlayingOpen = false;
      this.queueOpen = false;
      this.queueTracks = [];
      this.queueLoading = false;
    },
  },
});
