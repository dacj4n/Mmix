<script setup lang="ts">
import { useRouter } from 'vue-router';
import ModePicker from './ModePicker.vue';
import { useDeviceStore } from '../stores/device';
import { usePlayerStore } from '../stores/player';

const player = usePlayerStore();
const device = useDeviceStore();
const router = useRouter();
const speedOptions = [0.75, 1, 1.25, 1.5, 2];

function formatTime(valueMs: number): string {
  const total = Math.max(0, Math.floor(valueMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function onSeekInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  player.beginSeekDraft(Number(target.value));
}

function onSeek(event: Event): void {
  const target = event.target as HTMLInputElement;
  void player.seek(Number(target.value));
}

function onVolume(event: Event): void {
  const target = event.target as HTMLInputElement;
  player.setVolumeLocal(Number(target.value));
}

function switchTarget(): void {
  if (!player.session) {
    return;
  }
  if (player.session.targetType === 'device') {
    void player.switchTarget({ type: 'local' });
    return;
  }
  if (device.selectedDeviceId) {
    void player.switchTarget({ type: 'device', deviceId: device.selectedDeviceId });
    return;
  }
  void router.push('/devices');
}

function cycleSpeed(): void {
  const currentIndex = speedOptions.indexOf(player.speed);
  const next = speedOptions[(currentIndex + 1) % speedOptions.length] ?? 1;
  void player.setSpeed(next);
}
</script>

<template>
  <div class="player-bar">
    <div class="progress-line">
      <span>{{ formatTime(player.positionMs) }}</span>
      <input
        class="progress-slider"
        type="range"
        min="0"
        :max="Math.max(player.durationMs, 1)"
        :value="player.positionMs"
        aria-label="播放进度"
        @input="onSeekInput"
        @change="onSeek"
      />
      <span>{{ formatTime(player.durationMs) }}</span>
    </div>

    <div class="now-track">
      <div
        class="cover-wrap"
        role="button"
        title="打开播放详情和歌词"
        @click="player.openNowPlaying()"
      >
        <img
          v-if="player.track?.coverUrl"
          class="player-cover"
          :src="player.track.coverUrl"
          alt=""
        />
        <span v-else class="player-cover player-cover-placeholder">♪</span>
        <span v-if="player.playing" class="equalizer" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
      </div>
      <div class="player-meta" @click="player.openNowPlaying()">
        <strong>{{ player.track?.title ?? '未播放' }}</strong>
        <small>{{ player.track?.artists.join(' / ') ?? 'MMIX' }}</small>
        <span v-if="player.queue" class="queue-label">
          {{ player.queue.title }} · {{ player.queue.currentIndex + 1 }}/{{ player.queue.total }} ·
          {{ player.queueSourceLabel }}
        </span>
      </div>
    </div>

    <div class="player-controls">
      <button type="button" aria-label="上一首" @click="player.previous()">
        <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
          <path
            d="M7 5v14M18 6.5 9.5 12l8.5 5.5V6.5Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      <button
        class="primary-control"
        type="button"
        :aria-label="player.playing ? '暂停' : '播放'"
        @click="player.toggle()"
      >
        <svg v-if="player.playing" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M8 6v12M16 6v12"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
          />
        </svg>
        <svg v-else viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="m9 6 9 6-9 6V6Z" fill="currentColor" />
        </svg>
      </button>

      <button type="button" aria-label="下一首" @click="player.next()">
        <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
          <path
            d="M17 5v14M6 6.5 14.5 12 6 17.5V6.5Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>

      <button
        class="target-control"
        type="button"
        :aria-label="player.session?.targetType === 'device' ? '切换到本机播放' : '切换到小爱音箱'"
        @click="switchTarget"
      >
        {{ player.session?.targetType === 'device' ? '本机' : '音箱' }}
      </button>
    </div>

    <div class="player-side">
      <button
        class="text-control playlist-control"
        :class="{ 'is-active': player.queueOpen }"
        type="button"
        :aria-label="`播放列表，${player.queue?.total ?? 0} 首`"
        @click="player.toggleQueue()"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path
            d="M5 7h14M5 12h14M5 17h9"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
        <span>列表 {{ player.queue?.total ?? 0 }}</span>
      </button>
      <button class="text-control lyrics-control" type="button" @click="player.openNowPlaying()">
        歌词
      </button>
      <ModePicker />
      <button class="text-control" type="button" aria-label="播放速度" @click="cycleSpeed">
        {{ player.speed.toFixed(2) }}x
      </button>
      <div class="volume-control">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path
            d="M5 10v4h3l4 3V7l-4 3H5Zm11-2.2a5 5 0 0 1 0 8.4M18.5 5a8.5 8.5 0 0 1 0 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <input
          class="volume-slider"
          type="range"
          min="0"
          max="100"
          :value="player.volume"
          aria-label="音量"
          @input="onVolume"
          @change="player.commitVolume()"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.player-bar {
  position: fixed;
  bottom: 18px;
  left: 50%;
  z-index: 9000;
  display: grid;
  grid-template-columns: minmax(240px, 1fr) auto minmax(210px, 0.8fr);
  gap: 18px;
  align-items: center;
  width: min(1220px, calc(100vw - 40px));
  padding: 10px 20px 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  background: rgba(18, 19, 21, 0.94);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.46);
  backdrop-filter: blur(24px);
  transform: translate3d(-50%, 0, 0);
}

.progress-line {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 34px;
  gap: 8px;
  align-items: center;
  color: #7b818d;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.progress-line span:last-child {
  text-align: right;
}

.progress-slider,
.volume-slider {
  width: 100%;
  height: 3px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
}

.progress-slider {
  opacity: 0.72;
  transition: opacity 160ms ease;
}

.progress-slider:hover {
  opacity: 1;
}

.now-track {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.cover-wrap {
  position: relative;
  width: 50px;
  height: 50px;
  flex: 0 0 50px;
  border-radius: 10px;
  cursor: pointer;
  outline: 0;
}

.player-cover {
  width: 50px;
  height: 50px;
  border-radius: 10px;
  object-fit: cover;
}

.player-cover-placeholder {
  display: grid;
  place-items: center;
  background: #24262a;
  color: var(--accent);
  font-size: 17px;
}

.equalizer {
  position: absolute;
  right: 3px;
  bottom: 3px;
  display: flex;
  align-items: flex-end;
  gap: 1.5px;
  height: 12px;
  padding: 3px;
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.64);
}

.equalizer i {
  display: block;
  width: 2px;
  border-radius: 2px;
  background: var(--accent);
  animation: equalize 0.8s ease-in-out infinite alternate;
}

.equalizer i:nth-child(1) {
  height: 4px;
}

.equalizer i:nth-child(2) {
  height: 8px;
  animation-delay: -0.2s;
}

.equalizer i:nth-child(3) {
  height: 5px;
  animation-delay: -0.4s;
}

.player-meta {
  min-width: 0;
  cursor: pointer;
}

.player-meta strong,
.player-meta small,
.queue-label {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player-meta strong {
  color: #f7f8fa;
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.player-meta small {
  margin-top: 4px;
  color: #a3a9b4;
  font-size: 13px;
}

.queue-label {
  margin-top: 4px;
  color: #7d838f;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 11px;
}

.player-controls {
  display: flex;
  align-items: center;
  gap: 5px;
}

.player-controls button {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #9ca2ae;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease,
    transform 120ms ease;
}

.player-controls button:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #f4f5f7;
}

.player-controls button:active {
  transform: scale(0.94);
}

.player-controls .primary-control {
  width: 38px;
  height: 38px;
  margin: 0 4px;
  border-radius: 50%;
  background: var(--accent);
  color: #07130b;
  box-shadow: 0 6px 20px rgba(34, 197, 94, 0.26);
}

.player-controls .primary-control:hover {
  background: var(--accent-hover);
  color: #07130b;
}

.target-control {
  min-width: 36px;
  height: 24px;
  margin-left: 4px;
  padding: 0 8px;
  border: 1px solid rgba(34, 197, 94, 0.28);
  border-radius: 999px;
  background: var(--accent-soft);
  color: #8de8ad;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}

.target-control:hover {
  color: #d5ffe2;
  border-color: rgba(34, 197, 94, 0.5);
}

.player-side {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.text-control {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: #a0a6b1;
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.playlist-control.is-active {
  background: var(--accent-soft);
  color: #8de8ad;
}

.text-control:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #e6e8ed;
}

.volume-control {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 3px;
  color: #747a86;
}

.volume-slider {
  width: 72px;
}

@keyframes equalize {
  to {
    height: 10px;
  }
}

@media (max-width: 900px) {
  .player-bar {
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: 8px;
    bottom: 10px;
    width: calc(100vw - 20px);
    padding: 8px 12px 10px;
  }

  .player-side {
    display: none;
  }

  .progress-line {
    grid-column: 1 / -1;
  }
}
</style>
