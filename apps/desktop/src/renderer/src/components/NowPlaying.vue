<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { usePlayerStore } from '../stores/player';

const player = usePlayerStore();
const lyricsContainer = ref<HTMLElement | null>(null);

const modeLabels = {
  order: '顺序播放',
  loop: '列表循环',
  random: '随机播放',
  single: '单曲循环',
} as const;

const modeLabel = computed(() => modeLabels[player.mode]);
const currentLine = computed(() => player.currentLyricIndex);
const speedOptions = [0.75, 1, 1.25, 1.5, 2];

const backgroundStyle = computed(() =>
  player.track?.coverUrl
    ? {
        backgroundImage: `url("${player.track.coverUrl}")`,
      }
    : {},
);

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

function cycleSpeed(): void {
  const index = speedOptions.indexOf(player.speed);
  void player.setSpeed(speedOptions[(index + 1) % speedOptions.length] ?? 1);
}

type ScrollMode = 'auto' | 'smooth' | 'instant';

function scrollToCurrentLine(behavior: ScrollMode = 'smooth'): void {
  const container = lyricsContainer.value;
  if (!container || currentLine.value < 0) {
    return;
  }

  const line = container.querySelector<HTMLElement>(`[data-line="${currentLine.value}"]`);
  if (!line) {
    return;
  }

  container.scrollTo({
    top: line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2,
    behavior,
  });
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    player.closeNowPlaying();
  }
}

watch(currentLine, () => {
  void nextTick(() => scrollToCurrentLine());
});

watch(
  () => player.track?.id,
  () => {
    if (lyricsContainer.value) {
      lyricsContainer.value.scrollTop = 0;
    }
    void nextTick(() => scrollToCurrentLine('instant'));
  },
);

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  void nextTick(() => scrollToCurrentLine('instant'));
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div class="now-playing" :style="backgroundStyle">
    <div class="now-playing-shade"></div>

    <header class="now-header">
      <div>
        <p class="eyebrow">NOW PLAYING</p>
        <strong>正在播放</strong>
      </div>
      <button
        class="close-button"
        type="button"
        aria-label="关闭播放详情"
        @click="player.closeNowPlaying()"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            d="m6 6 12 12M18 6 6 18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </header>

    <div class="now-content">
      <section class="now-left">
        <div class="big-cover-wrap">
          <img
            v-if="player.track?.coverUrl"
            class="big-cover"
            :src="player.track.coverUrl"
            alt=""
          />
          <div v-else class="big-cover big-cover-placeholder">♪</div>
          <div v-if="player.playing" class="cover-equalizer" aria-hidden="true">
            <i></i><i></i><i></i><i></i>
          </div>
        </div>

        <div class="track-info">
          <h1>{{ player.track?.title ?? '未播放' }}</h1>
          <p>{{ player.track?.artists.join(' / ') ?? '未知歌手' }}</p>
          <span v-if="player.track?.album">{{ player.track.album }}</span>
        </div>

        <div class="progress-section">
          <div class="time-row">
            <span>{{ formatTime(player.positionMs) }}</span>
            <span>{{ formatTime(player.durationMs) }}</span>
          </div>
          <input
            class="big-slider"
            type="range"
            min="0"
            :max="Math.max(player.durationMs, 1)"
            :value="player.positionMs"
            aria-label="播放进度"
            @input="onSeekInput"
            @change="onSeek"
          />
        </div>

        <div class="main-controls">
          <button type="button" aria-label="上一首" @click="player.previous()">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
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
            class="main-play"
            type="button"
            :aria-label="player.playing ? '暂停' : '播放'"
            @click="player.toggle()"
          >
            <svg
              v-if="player.playing"
              viewBox="0 0 24 24"
              width="24"
              height="24"
              aria-hidden="true"
            >
              <path
                d="M8 6v12M16 6v12"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
              />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="m9 6 9 6-9 6V6Z" fill="currentColor" />
            </svg>
          </button>
          <button type="button" aria-label="下一首" @click="player.next()">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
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
        </div>

        <div class="secondary-controls">
          <button type="button" @click="player.cycleMode()">{{ modeLabel }}</button>
          <button type="button" @click="cycleSpeed">{{ player.speed.toFixed(2) }}x</button>
          <div class="volume">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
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

        <div class="queue-meta">
          <span>{{ player.queue?.title ?? '单曲播放' }} · {{ player.queueSourceLabel }}</span>
          <span v-if="player.queue"
            >{{ player.queue.currentIndex + 1 }} / {{ player.queue.total }}</span
          >
        </div>
      </section>

      <section class="lyrics-panel">
        <div class="lyrics-head">
          <div>
            <p class="eyebrow">LYRICS</p>
            <h2>歌词</h2>
          </div>
          <span v-if="player.lyricsLoading" class="lyrics-loading">加载中…</span>
        </div>

        <div ref="lyricsContainer" class="lyrics-scroll" aria-label="歌词">
          <div v-if="player.lyricsLoading" class="lyrics-empty">正在加载歌词…</div>
          <div v-else-if="player.lyricsError" class="lyrics-empty">{{ player.lyricsError }}</div>
          <div v-else-if="player.lyrics.length === 0" class="lyrics-empty">暂无歌词</div>
          <template v-else>
            <button
              v-for="(line, index) in player.lyrics"
              :key="`${line.timeMs}-${index}`"
              class="lyric-line"
              :class="{ 'is-active': index === currentLine, 'is-past': index < currentLine }"
              :data-line="index"
              type="button"
              @click="player.seekToLyric(index)"
            >
              <span>{{ line.text }}</span>
              <small v-if="line.translation">{{ line.translation }}</small>
            </button>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.now-playing {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: #111315;
  background-position: center;
  background-size: cover;
  color: #f4f5f7;
  will-change: transform;
}

.now-playing-shade {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(9, 10, 11, 0.94), rgba(9, 10, 11, 0.72)),
    linear-gradient(0deg, rgba(9, 10, 11, 0.88), transparent 58%);
  backdrop-filter: blur(34px) saturate(0.78);
}

.now-header,
.now-content {
  position: relative;
  z-index: 1;
}

.now-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 72px;
  padding: 0 clamp(22px, 4vw, 54px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.eyebrow {
  margin: 0 0 4px;
  color: #7b818c;
  font-size: 9px;
  font-weight: 650;
  letter-spacing: 0.2em;
}

.now-header strong {
  color: #e9ebee;
  font-size: 13px;
  font-weight: 600;
}

.close-button {
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.16);
  color: #a3a9b3;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.close-button:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
}

.now-content {
  display: grid;
  grid-template-columns: minmax(380px, 0.82fr) minmax(420px, 1.18fr);
  gap: clamp(32px, 5vw, 80px);
  width: 100%;
  max-width: 1380px;
  min-height: 0;
  flex: 1;
  margin: 0 auto;
  padding: clamp(28px, 4vw, 52px) clamp(22px, 4vw, 54px);
}

.now-left {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.big-cover-wrap {
  position: relative;
  width: min(330px, 42vh);
  max-width: 100%;
  aspect-ratio: 1;
  margin-bottom: 26px;
  border-radius: 18px;
  box-shadow: 0 28px 70px rgba(0, 0, 0, 0.42);
}

.big-cover {
  width: 100%;
  height: 100%;
  border-radius: 18px;
  object-fit: cover;
}

.big-cover-placeholder {
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #24282a, #151719);
  color: #6bdc91;
  font-size: 64px;
}

.cover-equalizer {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 22px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.58);
}

.cover-equalizer i {
  display: block;
  width: 3px;
  border-radius: 3px;
  background: var(--accent);
  animation: now-equalize 0.75s ease-in-out infinite alternate;
}

.cover-equalizer i:nth-child(1) {
  height: 7px;
}

.cover-equalizer i:nth-child(2) {
  height: 14px;
  animation-delay: -0.18s;
}

.cover-equalizer i:nth-child(3) {
  height: 10px;
  animation-delay: -0.32s;
}

.cover-equalizer i:nth-child(4) {
  height: 17px;
  animation-delay: -0.46s;
}

.track-info h1 {
  margin: 0;
  color: #f7f8fa;
  font-size: clamp(30px, 3.4vw, 42px);
  font-weight: 680;
  letter-spacing: -0.045em;
  line-height: 1.15;
}

.track-info p {
  margin: 10px 0 0;
  color: #b0b5bf;
  font-size: 16px;
}

.track-info > span {
  display: block;
  margin-top: 7px;
  color: #868c97;
  font-size: 12.5px;
}

.progress-section {
  display: grid;
  gap: 5px;
  margin-top: 26px;
}

.time-row {
  display: flex;
  justify-content: space-between;
  color: #858b96;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.big-slider,
.volume-slider {
  width: 100%;
  accent-color: var(--accent);
  cursor: pointer;
}

.big-slider {
  height: 5px;
}

.main-controls {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-top: 20px;
}

.main-controls button {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #b4bac4;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease,
    transform 120ms ease;
}

.main-controls button:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #ffffff;
}

.main-controls button:active {
  transform: scale(0.94);
}

.main-controls .main-play {
  width: 58px;
  height: 58px;
  background: var(--accent);
  color: #07130b;
  box-shadow: 0 10px 28px rgba(34, 197, 94, 0.28);
}

.main-controls .main-play:hover {
  background: var(--accent-hover);
  color: #07130b;
}

.secondary-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 20px;
}

.secondary-controls > button {
  height: 30px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 7px;
  background: transparent;
  color: #9096a0;
  font-size: 10px;
  cursor: pointer;
}

.secondary-controls > button:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #ffffff;
}

.volume {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: 4px;
  color: #7d838e;
}

.volume-slider {
  width: 88px;
}

.queue-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 24px;
  color: #777d88;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10.5px;
}

.lyrics-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 8px;
}

.lyrics-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: 0 8px 18px;
}

.lyrics-head h2 {
  margin: 0;
  color: #e4e7eb;
  font-size: 19px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.lyrics-loading {
  color: #717782;
  font-size: 10px;
}

.lyrics-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 12vh 8px 20vh;
  scrollbar-width: none;
}

.lyrics-scroll::-webkit-scrollbar {
  width: 0;
}

.lyrics-empty {
  padding: 40px 16px;
  color: #727883;
  font-size: 12px;
  text-align: center;
}

.lyric-line {
  display: block;
  width: 100%;
  padding: 10px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #8d939d;
  text-align: left;
  cursor: pointer;
  transition:
    color 180ms ease,
    background-color 180ms ease,
    transform 180ms ease;
}

.lyric-line:hover {
  background: rgba(255, 255, 255, 0.045);
  color: #d9dde3;
}

.lyric-line span {
  display: block;
  font-size: 19px;
  font-weight: 550;
  line-height: 1.62;
}

.lyric-line small {
  display: block;
  margin-top: 5px;
  color: #777e89;
  font-size: 13.5px;
  line-height: 1.55;
}

.lyric-line.is-past {
  color: #606671;
}

.lyric-line.is-active {
  background: rgba(34, 197, 94, 0.075);
  color: #8de8ad;
  transform: translateX(4px);
}

.lyric-line.is-active span {
  font-size: 23px;
  font-weight: 650;
}

.lyric-line.is-active small {
  color: #8bd0a2;
}

@keyframes now-equalize {
  to {
    height: 6px;
  }
}

@media (max-width: 980px) {
  .now-content {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .lyrics-panel {
    min-height: 360px;
  }
}
</style>
