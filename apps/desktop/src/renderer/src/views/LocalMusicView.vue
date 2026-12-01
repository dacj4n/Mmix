<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import TrackList from '../components/TrackList.vue';
import { useLocalStore } from '../stores/local';
import { usePlayerStore } from '../stores/player';
import type { Track } from '../services/api';

const local = useLocalStore();
const player = usePlayerStore();
let statusTimer: number | undefined;

function playAll(): void {
  if (local.tracks.length === 0) {
    return;
  }
  void player.playTrackList(
    local.tracks.map((track) => track.id),
    '本地音乐',
  );
}

function play(track: Track): void {
  const ids = local.tracks.map((item) => item.id);
  const index = Math.max(0, ids.indexOf(track.id));
  void player.playTrackList(ids, '本地音乐', index);
}

onMounted(() => {
  void local.bootstrap();
  statusTimer = window.setInterval(() => void local.refreshStatus(), 1500);
});

onUnmounted(() => {
  if (statusTimer !== undefined) {
    window.clearInterval(statusTimer);
  }
});
</script>

<template>
  <div class="local-page">
    <section class="page-head">
      <div>
        <p class="eyebrow">LOCAL MUSIC</p>
        <h2>本地音乐</h2>
        <p>扫描本地文件夹，所有歌曲都进入 MMIX 统一播放队列。</p>
      </div>
      <div class="head-actions">
        <button
          class="secondary-button"
          type="button"
          :disabled="local.scanning"
          @click="local.addFolder()"
        >
          添加文件夹
        </button>
        <button
          class="primary-button"
          type="button"
          :disabled="local.scanning"
          @click="local.scan()"
        >
          {{ local.scanning ? '扫描中…' : '重新扫描' }}
        </button>
      </div>
    </section>

    <p v-if="local.error" class="error-banner">{{ local.error }}</p>

    <section class="panel">
      <div class="panel-head">
        <div>
          <p class="eyebrow">FOLDERS</p>
          <h3>扫描目录</h3>
        </div>
        <span v-if="local.status" class="scan-status">
          {{
            local.status.running
              ? `${local.status.scanned}/${local.status.total}`
              : (local.status.lastError ?? '就绪')
          }}
        </span>
      </div>

      <div v-if="local.folders.length === 0" class="empty-state">
        <strong>还没有本地音乐目录</strong>
        <p>点击“添加文件夹”选择存放音乐的目录。</p>
      </div>
      <div v-else class="folder-list">
        <div v-for="folder in local.folders" :key="folder.id" class="folder-row">
          <span class="folder-icon">⌁</span>
          <div class="folder-copy">
            <strong>{{ folder.path }}</strong>
            <small>{{ folder.scanStatus }} · {{ folder.lastScanAt ?? '尚未扫描' }}</small>
          </div>
          <button
            class="secondary-button small"
            type="button"
            @click="local.removeFolder(folder.id)"
          >
            移除
          </button>
        </div>
      </div>
    </section>

    <section class="library-grid">
      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">LIBRARY</p>
            <h3>音乐库</h3>
          </div>
          <button
            class="primary-button small"
            type="button"
            :disabled="local.tracks.length === 0"
            @click="playAll"
          >
            播放全部
          </button>
        </div>

        <div class="search-row">
          <input
            v-model="local.query"
            type="search"
            placeholder="搜索本地歌曲、歌手或专辑"
            @keyup.enter="local.search()"
          />
          <button class="secondary-button" type="button" @click="local.search()">搜索</button>
        </div>

        <TrackList
          :tracks="local.tracks"
          :loading="local.loading"
          :active-track-id="player.track?.id"
          empty-text="还没有扫描到歌曲"
          @play="play"
        />
      </section>

      <aside class="panel side-panel">
        <p class="eyebrow">PLAYLISTS</p>
        <h3>快捷列表</h3>
        <div class="playlist-list">
          <button
            v-for="playlist in local.playlists"
            :key="playlist.id"
            class="playlist-row"
            type="button"
            @click="playAll"
          >
            <span>{{ playlist.title }}</span>
            <small>{{ playlist.count }} 首</small>
          </button>
        </div>
      </aside>
    </section>
  </div>
</template>

<style scoped>
.local-page {
  display: grid;
  gap: 24px;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.page-head p {
  margin: 8px 0 0;
  color: #8b919c;
  font-size: 12px;
}

.head-actions {
  display: flex;
  gap: 8px;
}

.eyebrow {
  margin: 0 0 7px;
  color: #858b96;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.18em;
}

h2,
h3 {
  margin: 0;
  color: #edf0f3;
}

h2 {
  font-size: 24px;
  letter-spacing: -0.03em;
}

h3 {
  font-size: 16px;
}

.panel {
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: rgba(19, 20, 22, 0.72);
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 18px;
}

.error-banner,
.scan-status {
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(170, 50, 50, 0.12);
  color: #ffb4b4;
  font-size: 12px;
}

.scan-status {
  background: var(--accent-soft);
  color: #9ee7b7;
}

.empty-state {
  padding: 30px 16px;
  color: #7d838e;
  text-align: center;
}

.folder-list,
.playlist-list {
  display: grid;
  gap: 8px;
}

.folder-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.025);
}

.folder-icon {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 9px;
  background: #24262a;
  color: #8de8ad;
}

.folder-copy {
  min-width: 0;
  flex: 1;
}

.folder-copy strong,
.folder-copy small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.folder-copy strong {
  color: #e4e7eb;
  font-size: 12px;
}

.folder-copy small {
  margin-top: 3px;
  color: #858b96;
  font-size: 10px;
}

.library-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 260px;
  gap: 18px;
}

.search-row {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.search-row input {
  min-width: 0;
  flex: 1;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #141518;
  color: #e7e9ec;
  font-size: 12px;
}

.playlist-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 12px;
  border: 0;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.03);
  color: #dfe2e7;
  cursor: pointer;
}

.playlist-row small {
  color: #858b96;
}

.primary-button,
.secondary-button {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.primary-button {
  border: 0;
  background: var(--accent);
  color: #07130b;
  font-weight: 650;
}

.secondary-button {
  border: 1px solid var(--border);
  background: transparent;
  color: #b0b5bf;
}

.secondary-button.small,
.primary-button.small {
  height: 28px;
  padding: 0 10px;
  font-size: 10px;
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (max-width: 1100px) {
  .library-grid {
    grid-template-columns: 1fr;
  }
}
</style>
