<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import type { Track } from '../services/api';

const props = defineProps<{
  tracks: Track[];
  loading?: boolean;
  emptyText?: string;
  activeTrackId?: string;
}>();

const emit = defineEmits<{
  play: [track: Track];
}>();

type ScrollMode = 'auto' | 'smooth';
const listRef = ref<HTMLElement | null>(null);

function scrollToActive(behavior: ScrollMode = 'smooth'): void {
  void nextTick(() => {
    const row = listRef.value?.querySelector<HTMLElement>('.track-row.is-active');
    const container = listRef.value?.closest<HTMLElement>('.app-main');
    if (!row || !container) {
      return;
    }

    const rowRect = row.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const top =
      container.scrollTop +
      rowRect.top -
      containerRect.top -
      container.clientHeight / 2 +
      rowRect.height / 2;

    container.scrollTo({ top: Math.max(0, top), behavior });
  });
}

watch(
  () => [props.activeTrackId, props.tracks.length],
  () => {
    if (props.activeTrackId) {
      scrollToActive();
    }
  },
);

onMounted(() => {
  if (props.activeTrackId) {
    scrollToActive('auto');
  }
});

defineExpose({ scrollToActive });

function formatDuration(durationMs?: number): string {
  if (!durationMs) {
    return '--:--';
  }

  const total = Math.floor(durationMs / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
</script>

<template>
  <div ref="listRef" class="track-list">
    <div v-if="loading" class="track-empty">
      <span class="empty-spinner"></span>
      正在加载歌曲…
    </div>
    <div v-else-if="tracks.length === 0" class="track-empty">
      {{ emptyText ?? '暂无歌曲' }}
    </div>

    <template v-else>
      <button
        v-for="(track, index) in tracks"
        :key="track.id"
        class="track-row"
        :class="{ 'is-active': track.id === activeTrackId }"
        type="button"
        @click="emit('play', track)"
      >
        <span class="track-index">{{ String(index + 1).padStart(2, '0') }}</span>
        <span class="track-cover-wrap">
          <img
            v-if="track.coverUrl"
            class="track-cover"
            :src="track.coverUrl"
            alt=""
            loading="lazy"
          />
          <span v-else class="track-cover track-cover-placeholder">♪</span>
          <span class="track-play" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="12" height="12">
              <path d="m9 6 9 6-9 6V6Z" fill="currentColor" />
            </svg>
          </span>
        </span>
        <span class="track-main">
          <strong>{{ track.title }}</strong>
          <small>{{ track.artists.join(' / ') || '未知歌手' }}</small>
        </span>
        <span class="track-album">{{ track.album ?? '—' }}</span>
        <span class="track-duration">{{ formatDuration(track.durationMs) }}</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.track-list {
  display: grid;
  gap: 2px;
}

.track-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 56px 20px;
  border: 1px dashed rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  color: var(--text-faint);
  font-size: 12px;
}

.empty-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(34, 197, 94, 0.18);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: track-spin 0.8s linear infinite;
}

.track-row {
  display: grid;
  grid-template-columns: 28px 40px minmax(0, 1.5fr) minmax(0, 1fr) 50px;
  gap: 12px;
  align-items: center;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms ease;
}

.track-row:hover {
  background: rgba(255, 255, 255, 0.045);
}

.track-row.is-active {
  background: rgba(34, 197, 94, 0.085);
}

.track-index {
  color: var(--text-faint);
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.track-row.is-active .track-index {
  color: var(--accent);
}

.track-cover-wrap {
  position: relative;
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
}

.track-cover {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
}

.track-cover-placeholder {
  display: grid;
  place-items: center;
  background: #232529;
  color: #6bdc91;
  font-size: 16px;
}

.track-play {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.58);
  color: #ffffff;
  opacity: 0;
  transition: opacity 150ms ease;
}

.track-row:hover .track-play,
.track-row.is-active .track-play {
  opacity: 1;
}

.track-main {
  min-width: 0;
}

.track-main strong,
.track-main small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.track-main strong {
  color: #eef0f3;
  font-size: 14.5px;
  font-weight: 550;
  letter-spacing: -0.01em;
}

.track-row.is-active .track-main strong {
  color: #8be7ab;
}

.track-main small {
  margin-top: 3px;
  color: #9aa0ab;
  font-size: 12.5px;
}

.track-album,
.track-duration {
  overflow: hidden;
  color: #8b919c;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.track-duration {
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

@keyframes track-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 900px) {
  .track-row {
    grid-template-columns: 24px 38px minmax(0, 1fr) 48px;
  }

  .track-album {
    display: none;
  }
}
</style>
