<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import LocatePlayingButton from '../components/LocatePlayingButton.vue';
import TrackList from '../components/TrackList.vue';
import type { Track } from '../services/api';
import { useAuthStore } from '../stores/auth';
import { useLibraryStore } from '../stores/library';
import { usePlayerStore } from '../stores/player';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const library = useLibraryStore();
const player = usePlayerStore();
const query = ref('');
const trackListRef = ref<InstanceType<typeof TrackList> | null>(null);
const locateVisible = computed(() =>
  Boolean(player.track && library.searchResults.some((track) => track.id === player.track?.id)),
);

function submit(): void {
  const value = query.value.trim();
  if (value) {
    void router.push({ name: 'search', query: { q: value } });
  }
}

function play(track: Track): void {
  const ids = library.searchResults.map((item) => item.id);
  const index = library.searchResults.findIndex((item) => item.id === track.id);
  void player.playTrackList(ids, `搜索：${library.searchQuery}`, Math.max(index, 0));
}

watch(
  () => route.query.q,
  (value) => {
    const nextQuery = String(value ?? '').trim();
    query.value = nextQuery;
    if (nextQuery && auth.isLoggedIn) {
      void library.search(nextQuery);
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="eyebrow">SEARCH</p>
        <h2>搜索歌曲</h2>
        <p>输入关键词，从网易云曲库中查找并开始播放。</p>
      </div>
      <span class="result-count">{{ library.searchResults.length }} 个结果</span>
    </header>

    <form class="search-form" @submit.prevent="submit">
      <input v-model="query" type="search" placeholder="搜索歌曲、歌手或专辑" />
      <button type="submit">搜索</button>
    </form>

    <p v-if="library.error" class="page-error">{{ library.error }}</p>

    <TrackList
      ref="trackListRef"
      :tracks="library.searchResults"
      :loading="library.loading"
      :active-track-id="player.track?.id"
      :empty-text="auth.isLoggedIn ? '输入关键词开始搜索' : '登录网易云后可搜索歌曲'"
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

.result-count {
  color: #676d78;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 9px;
}

.search-form {
  display: flex;
  gap: 8px;
  max-width: 560px;
}

.search-form input {
  width: 100%;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 9px;
  outline: none;
  background: rgba(20, 20, 22, 0.78);
  color: #eef0f3;
  font-size: 14px;
  transition: border-color 160ms ease;
}

.search-form input:focus {
  border-color: rgba(34, 197, 94, 0.42);
}

.search-form button {
  padding: 0 18px;
  border: 0;
  border-radius: 9px;
  background: var(--accent);
  color: #07130b;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    transform 120ms ease;
}

.search-form button:hover {
  background: var(--accent-hover);
}

.search-form button:active {
  transform: scale(0.97);
}

.page-error {
  margin: 0;
  color: #ff9385;
  font-size: 11px;
}
</style>
