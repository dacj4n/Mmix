<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import LocatePlayingButton from '../components/LocatePlayingButton.vue';
import TrackList from '../components/TrackList.vue';
import type { Track } from '../services/api';
import { useAuthStore } from '../stores/auth';
import { useLibraryStore } from '../stores/library';
import { usePlayerStore } from '../stores/player';

const auth = useAuthStore();
const library = useLibraryStore();
const player = usePlayerStore();
const trackListRef = ref<InstanceType<typeof TrackList> | null>(null);
const locateVisible = computed(() =>
  Boolean(player.track && library.favorites.some((track) => track.id === player.track?.id)),
);

function play(track: Track): void {
  const ids = library.favorites.map((item) => item.id);
  const index = library.favorites.findIndex((item) => item.id === track.id);
  void player.playTrackList(ids, '我喜欢的音乐', Math.max(index, 0));
}

function playAll(): void {
  if (library.favorites.length > 0) {
    void player.playTrackList(
      library.favorites.map((track) => track.id),
      '我喜欢的音乐',
    );
  }
}

onMounted(() => {
  if (auth.isLoggedIn) {
    void library.loadFavorites();
  }
});
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="eyebrow">FAVORITES</p>
        <h2>我喜欢的音乐</h2>
        <p>来自网易云收藏，当前加载 {{ library.favorites.length }} 首。</p>
      </div>
      <div class="head-actions">
        <button
          type="button"
          class="primary-button"
          :disabled="library.loading || library.favorites.length === 0"
          @click="playAll"
        >
          播放全部
        </button>
        <button type="button" class="ghost-button" @click="library.loadFavorites()">刷新</button>
      </div>
    </header>

    <p v-if="library.error" class="page-error">{{ library.error }}</p>

    <TrackList
      ref="trackListRef"
      :tracks="library.favorites"
      :loading="library.loading"
      :active-track-id="player.track?.id"
      empty-text="还没有收藏歌曲"
      @play="play"
    />

    <LocatePlayingButton :visible="locateVisible" @locate="trackListRef?.scrollToActive()" />
  </div>
</template>

<style scoped>
.page {
  display: grid;
  gap: 18px;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #7280a0;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.2em;
}

.page-head h2 {
  margin: 0;
  color: #f2f4f6;
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.04em;
}

.page-head p {
  margin: 8px 0 0;
  color: #9298a3;
  font-size: 12px;
}

.head-actions {
  display: flex;
  gap: 9px;
}

.primary-button,
.ghost-button {
  height: 36px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 11px;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    border-color 150ms ease,
    transform 120ms ease;
}

.primary-button {
  border: 0;
  background: var(--accent);
  color: #07130b;
  font-weight: 650;
}

.primary-button:hover {
  background: var(--accent-hover);
}

.primary-button:active,
.ghost-button:active {
  transform: scale(0.97);
}

.primary-button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.ghost-button {
  border: 1px solid var(--border);
  background: transparent;
  color: #858b96;
}

.ghost-button:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #e8eaee;
}

.page-error {
  margin: 0;
  color: #ff9385;
  font-size: 11px;
}
</style>
