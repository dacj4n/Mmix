<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import LocatePlayingButton from '../components/LocatePlayingButton.vue';
import TrackList from '../components/TrackList.vue';
import type { Track } from '../services/api';
import { useLibraryStore } from '../stores/library';
import { usePlayerStore } from '../stores/player';

const route = useRoute();
const router = useRouter();
const library = useLibraryStore();
const player = usePlayerStore();

const playlistId = computed(() => String(route.params.id ?? ''));
const playlist = computed(() => library.currentPlaylist);
const tracks = computed(() => library.playlistTracks);
const trackListRef = ref<InstanceType<typeof TrackList> | null>(null);
const locateVisible = computed(() =>
  Boolean(player.track && tracks.value.some((track) => track.id === player.track?.id)),
);

function play(track: Track): void {
  const index = tracks.value.findIndex((item) => item.id === track.id);
  if (playlistId.value && index >= 0) {
    void player.playPlaylist(playlistId.value, index);
    return;
  }

  void player.playTrack(track.id);
}

function playAll(): void {
  if (playlistId.value) {
    void player.playPlaylist(playlistId.value);
  }
}

watch(
  playlistId,
  (id) => {
    if (id) {
      void library.loadPlaylist(id);
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="page">
    <button class="back-button" type="button" @click="router.back()">← 返回</button>

    <header class="playlist-hero">
      <div class="cover-wrap">
        <img v-if="playlist?.coverUrl" :src="playlist.coverUrl" alt="" />
        <span v-else class="cover-fallback">♪</span>
      </div>

      <div class="playlist-info">
        <p class="eyebrow">PLAYLIST</p>
        <h2>{{ playlist?.name ?? '歌单' }}</h2>
        <p>{{ playlist?.trackCount ?? tracks.length }} 首歌曲 · {{ tracks.length }} 首已加载</p>
        <div class="playlist-actions">
          <button
            type="button"
            class="primary-button"
            :disabled="library.loading || tracks.length === 0"
            @click="playAll"
          >
            播放全部
          </button>
          <button type="button" class="ghost-button" @click="library.loadPlaylist(playlistId)">
            刷新
          </button>
        </div>
      </div>
    </header>

    <p v-if="library.error" class="page-error">{{ library.error }}</p>

    <TrackList
      ref="trackListRef"
      :tracks="tracks"
      :loading="library.loading"
      :active-track-id="player.track?.id"
      empty-text="这个歌单还没有歌曲"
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

.back-button {
  justify-self: start;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: #9298a3;
  font-size: 12px;
  cursor: pointer;
  transition: color 150ms ease;
}

.back-button:hover {
  color: #e8eaee;
}

.playlist-hero {
  display: flex;
  align-items: flex-end;
  gap: 24px;
  padding: 26px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  border-radius: 18px;
  background:
    linear-gradient(115deg, rgba(26, 28, 30, 0.96), rgba(13, 14, 15, 0.9)),
    radial-gradient(circle at 82% 16%, rgba(34, 197, 94, 0.14), transparent 24rem);
}

.cover-wrap {
  width: 150px;
  height: 150px;
  flex: 0 0 150px;
  overflow: hidden;
  border-radius: 14px;
  background: #202226;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.34);
}

.cover-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-fallback {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  background: linear-gradient(145deg, #24282a, #151719);
  color: #6bdc91;
  font-size: 44px;
}

.eyebrow {
  margin: 0 0 8px;
  color: #858b96;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.18em;
}

.playlist-info h2 {
  margin: 0;
  color: #f2f4f6;
  font-size: clamp(28px, 4vw, 46px);
  font-weight: 680;
  letter-spacing: -0.05em;
  line-height: 1.08;
}

.playlist-info > p {
  margin: 10px 0 0;
  color: #989ea8;
  font-size: 12px;
}

.playlist-actions {
  display: flex;
  gap: 9px;
  margin-top: 20px;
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

@media (max-width: 800px) {
  .playlist-hero {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
