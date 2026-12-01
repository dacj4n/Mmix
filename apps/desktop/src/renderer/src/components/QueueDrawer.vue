<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import { usePlayerStore } from '../stores/player';

const player = usePlayerStore();
const listRef = ref<HTMLElement | null>(null);

type ScrollMode = 'auto' | 'smooth';

function scrollToCurrent(behavior: ScrollMode = 'smooth'): void {
  void nextTick(() => {
    const row = listRef.value?.querySelector<HTMLElement>('.queue-row.is-active');
    const container = listRef.value;
    if (!row || !container) {
      return;
    }

    container.scrollTo({
      top: row.offsetTop - container.clientHeight / 2 + row.clientHeight / 2,
      behavior,
    });
  });
}

watch(
  () => [player.queue?.currentIndex, player.queueTracks.length],
  () => {
    if (player.queue?.currentIndex !== undefined) {
      scrollToCurrent();
    }
  },
);

onMounted(() => {
  if (player.queue?.currentIndex !== undefined) {
    scrollToCurrent('auto');
  }
});

function formatDuration(durationMs?: number): string {
  if (!durationMs) {
    return '--:--';
  }
  const total = Math.floor(durationMs / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
</script>

<template>
  <aside class="queue-drawer" aria-label="播放列表">
    <header class="queue-header">
      <div>
        <p class="eyebrow">PLAY QUEUE</p>
        <strong>{{ player.queue?.title ?? '播放列表' }}</strong>
        <span>{{ player.queueTracks.length }} 首</span>
      </div>
      <button
        class="queue-close"
        type="button"
        aria-label="关闭播放列表"
        @click="player.closeQueue()"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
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

    <div ref="listRef" class="queue-list">
      <div v-if="player.queueLoading" class="queue-empty">正在加载播放列表…</div>
      <div v-else-if="player.queueTracks.length === 0" class="queue-empty">当前没有播放队列</div>
      <button
        v-for="(track, index) in player.queueTracks"
        v-else
        :key="track.id"
        class="queue-row"
        :class="{ 'is-active': index === player.queue?.currentIndex }"
        type="button"
        @click="player.playQueueIndex(index)"
      >
        <span class="queue-index">{{ String(index + 1).padStart(2, '0') }}</span>
        <img
          v-if="track.coverUrl"
          class="queue-cover"
          :src="track.coverUrl"
          alt=""
          loading="lazy"
        />
        <span v-else class="queue-cover queue-cover-placeholder">♪</span>
        <span class="queue-track">
          <strong>{{ track.title }}</strong>
          <small>{{ track.artists.join(' / ') || '未知歌手' }}</small>
        </span>
        <span class="queue-duration">{{ formatDuration(track.durationMs) }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.queue-drawer {
  position: fixed;
  right: 20px;
  bottom: 116px;
  z-index: 9400;
  display: flex;
  width: min(390px, calc(100vw - 40px));
  max-height: calc(100vh - 180px);
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 16px;
  background: rgba(18, 19, 21, 0.96);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(24px);
}

.queue-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 16px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.eyebrow {
  margin: 0 0 5px;
  color: #858b96;
  font-size: 9px;
  font-weight: 650;
  letter-spacing: 0.18em;
}

.queue-header strong {
  display: block;
  overflow: hidden;
  max-width: 280px;
  color: #f0f2f5;
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-header span {
  display: block;
  margin-top: 4px;
  color: #858b96;
  font-size: 11px;
}

.queue-close {
  display: grid;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #8b919c;
  cursor: pointer;
}

.queue-close:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #ffffff;
}

.queue-list {
  min-height: 80px;
  overflow-y: auto;
  padding: 6px;
  scrollbar-width: thin;
  scrollbar-color: rgba(140, 148, 160, 0.25) transparent;
}

.queue-list::-webkit-scrollbar {
  width: 4px;
}

.queue-list::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: rgba(140, 148, 160, 0.25);
}

.queue-empty {
  padding: 40px 16px;
  color: #7b818d;
  font-size: 12px;
  text-align: center;
}

.queue-row {
  display: grid;
  grid-template-columns: 24px 34px minmax(0, 1fr) 42px;
  gap: 9px;
  align-items: center;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms ease;
}

.queue-row:hover {
  background: rgba(255, 255, 255, 0.05);
}

.queue-row.is-active {
  background: rgba(34, 197, 94, 0.09);
}

.queue-index {
  color: #6d737e;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10px;
}

.queue-row.is-active .queue-index,
.queue-row.is-active .queue-track strong {
  color: #8de8ad;
}

.queue-cover {
  width: 34px;
  height: 34px;
  border-radius: 7px;
  object-fit: cover;
}

.queue-cover-placeholder {
  display: grid;
  place-items: center;
  background: #24262a;
  color: #6bdc91;
  font-size: 14px;
}

.queue-track {
  min-width: 0;
}

.queue-track strong,
.queue-track small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-track strong {
  color: #e7e9ed;
  font-size: 12.5px;
  font-weight: 550;
}

.queue-track small {
  margin-top: 3px;
  color: #8d939e;
  font-size: 11px;
}

.queue-duration {
  color: #767c87;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 10px;
  text-align: right;
}
</style>
