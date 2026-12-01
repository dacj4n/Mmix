<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { Playlist } from '../services/api';
import { useAuthStore } from '../stores/auth';
import { useLibraryStore } from '../stores/library';
import { usePlayerStore } from '../stores/player';

const auth = useAuthStore();
const library = useLibraryStore();
const player = usePlayerStore();
const router = useRouter();
const query = ref('');
const isLoggedIn = computed(() => auth.isLoggedIn);

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) {
    return '夜深了';
  }
  if (hour < 12) {
    return '早上好';
  }
  if (hour < 18) {
    return '下午好';
  }
  return '晚上好';
});

const heroStyle = computed(() =>
  auth.user?.avatarUrl
    ? {
        backgroundImage: `url("${auth.user.avatarUrl}")`,
      }
    : {},
);

function submitSearch(): void {
  const value = query.value.trim();
  if (value) {
    void router.push({ name: 'search', query: { q: value } });
  }
}

function logout(): void {
  void auth.logout();
}

function openPlaylist(playlist: Playlist): void {
  void router.push({ name: 'playlist', params: { id: playlist.id } });
}

function playPlaylist(playlist: Playlist): void {
  void player.playPlaylist(playlist.id);
}

onMounted(() => {
  if (auth.isLoggedIn && library.playlists.length === 0) {
    void library.loadPlaylists();
  }
});
</script>

<template>
  <div class="home">
    <section class="home-hero" :style="heroStyle">
      <div class="hero-image-shade"></div>
      <div class="hero-vignette"></div>

      <div class="hero-content">
        <p class="eyebrow">{{ isLoggedIn ? 'WELCOME BACK' : 'LOCAL PLAYER' }}</p>
        <template v-if="isLoggedIn">
          <h1>
            {{ greeting }}，<span>{{ auth.user?.displayName ?? '网易云用户' }}</span>
          </h1>
          <p class="hero-sub">从你的个人歌单开始，选一首歌，播放到本机或小爱音箱。</p>

          <form class="hero-search" @submit.prevent="submitSearch">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M10.8 18.1a7.3 7.3 0 1 0 0-14.6 7.3 7.3 0 0 0 0 14.6Zm5.3-1.7 4.4 4.4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
            <input v-model="query" type="search" placeholder="搜索歌曲、歌手或专辑" />
            <button type="submit">搜索</button>
          </form>
        </template>
        <template v-else>
          <h1>本地播放器</h1>
          <p class="hero-sub">
            不登录也能进入 MMIX。播放器与音源、音箱控制是独立的，连接网易云后会在这里显示个人歌单。
          </p>
          <router-link class="hero-search hero-login" to="/login">
            <span>连接网易云音乐</span>
          </router-link>
        </template>
      </div>

      <div class="hero-side">
        <template v-if="isLoggedIn">
          <div class="hero-stat">
            <strong>{{ library.playlists.length }}</strong>
            <span>网易云歌单</span>
          </div>
          <button class="logout-button" type="button" @click="logout">退出登录</button>
        </template>
        <div v-else class="hero-stat">
          <strong>—</strong>
          <span>未连接音源</span>
        </div>
      </div>
    </section>

    <section class="quick-grid">
      <router-link v-if="isLoggedIn" class="quick-card" to="/favorites">
        <span class="quick-icon">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path
              d="M12 20.2 4.7 13a4.6 4.6 0 0 1 6.5-6.5l.8.8.8-.8A4.6 4.6 0 0 1 19.3 13L12 20.2Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <span class="quick-copy">
          <strong>网易云我喜欢的音乐</strong>
          <small>来自网易云音源</small>
        </span>
        <span class="quick-arrow">→</span>
      </router-link>
      <router-link v-else class="quick-card" to="/login">
        <span class="quick-icon">+</span>
        <span class="quick-copy">
          <strong>连接网易云音源</strong>
          <small>扫码后显示个人歌单</small>
        </span>
        <span class="quick-arrow">→</span>
      </router-link>

      <router-link class="quick-card" :to="isLoggedIn ? '/search' : '/login'">
        <span class="quick-icon">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path
              d="M10.8 18.1a7.3 7.3 0 1 0 0-14.6 7.3 7.3 0 0 0 0 14.6Zm5.3-1.7 4.4 4.4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <span class="quick-copy">
          <strong>搜索歌曲</strong>
          <small>按关键词查找</small>
        </span>
        <span class="quick-arrow">→</span>
      </router-link>

      <div class="quick-card is-muted">
        <span class="quick-icon">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path
              d="M4 6.5h16v11H4zM8 17.5v2M16 17.5v2M8 10h8"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <span class="quick-copy">
          <strong>本地音乐</strong>
          <small>文件夹扫描将在 M2 接入</small>
        </span>
        <span class="quick-tag">M2</span>
      </div>
    </section>

    <section v-if="isLoggedIn" class="playlists-section">
      <div class="section-head">
        <div>
          <p class="eyebrow">PERSONAL PLAYLISTS</p>
          <h2>你的歌单</h2>
        </div>
        <div class="section-actions">
          <span>{{ library.playlists.length }} 个</span>
          <button type="button" :disabled="library.loading" @click="library.loadPlaylists()">
            刷新
          </button>
        </div>
      </div>

      <p v-if="library.error" class="section-error">{{ library.error }}</p>

      <div v-if="library.loading && library.playlists.length === 0" class="playlist-grid">
        <div v-for="item in 10" :key="item" class="playlist-skeleton">
          <span class="skeleton-cover"></span>
          <span class="skeleton-line"></span>
          <span class="skeleton-line short"></span>
        </div>
      </div>
      <div v-else-if="library.playlists.length === 0" class="empty-state">
        <strong>还没有读到歌单</strong>
        <p>确认网易云登录状态，或点击刷新重试。</p>
      </div>
      <div v-else class="playlist-grid">
        <article
          v-for="playlist in library.playlists"
          :key="playlist.id"
          class="playlist-card"
          tabindex="0"
          @click="openPlaylist(playlist)"
          @keydown.enter="openPlaylist(playlist)"
        >
          <div class="cover-wrap">
            <img v-if="playlist.coverUrl" :src="playlist.coverUrl" alt="" loading="lazy" />
            <span v-else class="cover-fallback">♪</span>
            <button
              class="card-play"
              type="button"
              aria-label="播放这个歌单"
              @click.stop="playPlaylist(playlist)"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="m9 6 9 6-9 6V6Z" fill="currentColor" />
              </svg>
            </button>
          </div>
          <strong class="playlist-name">{{ playlist.name }}</strong>
          <small class="playlist-count">{{ playlist.trackCount ?? 0 }} 首歌曲</small>
        </article>
      </div>
    </section>

    <section v-else class="playlists-section">
      <div class="section-head">
        <div>
          <p class="eyebrow">SOURCES</p>
          <h2>音源</h2>
        </div>
      </div>
      <div class="empty-state">
        <strong>当前是本地播放器模式</strong>
        <p>连接网易云后，这里会显示你的个人歌单。小爱音箱控制会在设备模块中独立管理。</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  display: grid;
  gap: 26px;
}

.home-hero {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  min-height: 280px;
  padding: clamp(26px, 4vw, 48px);
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.075);
  border-radius: 20px;
  background-color: #17191b;
  background-position: center 28%;
  background-size: cover;
  isolation: isolate;
}

.hero-image-shade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(
      90deg,
      rgba(10, 11, 12, 0.9),
      rgba(10, 11, 12, 0.5) 58%,
      rgba(10, 11, 12, 0.74)
    ),
    linear-gradient(0deg, rgba(9, 10, 11, 0.88), transparent 62%);
  backdrop-filter: blur(7px) saturate(0.86);
}

.hero-vignette {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(circle at 82% 18%, rgba(34, 197, 94, 0.15), transparent 24rem);
  pointer-events: none;
}

.hero-content {
  position: relative;
  z-index: 1;
  max-width: 660px;
}

.eyebrow {
  margin: 0 0 9px;
  color: #858b96;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.18em;
}

.hero-content h1 {
  margin: 0;
  color: #f7f8fa;
  font-size: clamp(34px, 4.7vw, 58px);
  font-weight: 680;
  letter-spacing: -0.055em;
  line-height: 1.04;
}

.hero-content h1 span {
  color: #8de8ad;
}

.hero-sub {
  max-width: 540px;
  margin: 14px 0 0;
  color: #b0b5bf;
  font-size: 13.5px;
  line-height: 1.7;
}

.hero-search {
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: 470px;
  margin-top: 24px;
  padding: 6px 7px 6px 13px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 11px;
  background: rgba(8, 9, 10, 0.48);
  color: #8c929e;
  backdrop-filter: blur(16px);
  transition:
    border-color 180ms ease,
    background-color 180ms ease;
}

.hero-search:focus-within {
  border-color: rgba(34, 197, 94, 0.42);
  background: rgba(8, 9, 10, 0.66);
}

.hero-login {
  justify-content: center;
  color: #9ee7b7;
  font-size: 12px;
}

.hero-login:hover {
  color: #d5ffe2;
  border-color: rgba(34, 197, 94, 0.42);
}

.hero-search input {
  min-width: 0;
  flex: 1;
  height: 34px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #f0f2f5;
  font-size: 12px;
}

.hero-search input::placeholder {
  color: #6d737e;
}

.hero-search button {
  height: 34px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  background: var(--accent);
  color: #07130b;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    transform 120ms ease;
}

.hero-search button:hover {
  background: var(--accent-hover);
}

.hero-search button:active {
  transform: scale(0.97);
}

.hero-side {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  gap: 18px;
  padding-left: 24px;
}

.hero-stat {
  padding-left: 18px;
  border-left: 1px solid rgba(255, 255, 255, 0.14);
}

.hero-stat strong,
.hero-stat span {
  display: block;
}

.hero-stat strong {
  color: #f5f7f8;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 24px;
  font-weight: 500;
}

.hero-stat span {
  margin-top: 3px;
  color: #868d99;
  font-size: 9px;
  letter-spacing: 0.08em;
}

.logout-button {
  height: 30px;
  padding: 0 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.18);
  color: #9299a4;
  font-size: 10px;
  cursor: pointer;
  transition:
    color 150ms ease,
    border-color 150ms ease;
}

.logout-button:hover {
  border-color: rgba(255, 255, 255, 0.25);
  color: #e4e7ec;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.quick-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: rgba(20, 20, 22, 0.68);
  transition:
    background-color 180ms ease,
    border-color 180ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.quick-card:hover {
  border-color: rgba(34, 197, 94, 0.22);
  background: rgba(25, 26, 28, 0.9);
  transform: translateY(-1px);
}

.quick-card.is-muted {
  opacity: 0.52;
}

.quick-icon {
  display: grid;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  place-items: center;
  border-radius: 9px;
  background: var(--accent-soft);
  color: var(--accent);
}

.quick-copy {
  min-width: 0;
  flex: 1;
}

.quick-copy strong,
.quick-copy small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-copy strong {
  color: #e5e7eb;
  font-size: 13px;
  font-weight: 600;
}

.quick-copy small {
  margin-top: 3px;
  color: #9298a3;
  font-size: 11.5px;
}

.quick-arrow {
  color: #737a86;
  font-size: 15px;
  transition:
    color 150ms ease,
    transform 150ms ease;
}

.quick-card:hover .quick-arrow {
  color: var(--accent);
  transform: translateX(2px);
}

.quick-tag {
  padding: 3px 6px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 999px;
  color: #767d88;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 8px;
}

.playlists-section {
  display: grid;
  gap: 16px;
}

.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.section-head h2 {
  margin: 0;
  color: #f0f2f5;
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.035em;
}

.section-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #7e8490;
  font-size: 11px;
}

.section-actions button {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: transparent;
  color: #9298a3;
  font-size: 11px;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.section-actions button:hover {
  background: rgba(255, 255, 255, 0.05);
  color: #e4e7ec;
}

.section-error {
  margin: 0;
  color: #ff9385;
  font-size: 11px;
}

.playlist-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(145px, 1fr));
  gap: 18px 14px;
}

.playlist-card {
  min-width: 0;
  cursor: pointer;
  outline: 0;
}

.cover-wrap {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1;
  border-radius: 11px;
  background: #202226;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.2);
}

.cover-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition:
    transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
    filter 250ms ease;
}

.cover-fallback {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  background: linear-gradient(145deg, #24282a, #151719);
  color: #6bdc91;
  font-size: 27px;
}

.playlist-card:hover .cover-wrap img {
  transform: scale(1.045);
  filter: brightness(0.78);
}

.card-play {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--accent);
  color: #07130b;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28);
  opacity: 0;
  cursor: pointer;
  transform: translateY(6px) scale(0.94);
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 150ms ease;
}

.playlist-card:hover .card-play,
.card-play:focus-visible {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.card-play:hover {
  background: var(--accent-hover);
}

.playlist-name {
  display: block;
  overflow: hidden;
  margin-top: 9px;
  color: #e4e7eb;
  font-size: 14px;
  font-weight: 550;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playlist-count {
  display: block;
  margin-top: 4px;
  color: #8b919c;
  font-size: 12px;
}

.playlist-skeleton {
  display: grid;
  gap: 8px;
}

.skeleton-cover,
.skeleton-line {
  display: block;
  border-radius: 10px;
  background: linear-gradient(
    90deg,
    rgba(255, 255, 255, 0.025),
    rgba(255, 255, 255, 0.07),
    rgba(255, 255, 255, 0.025)
  );
  background-size: 200% 100%;
  animation: shimmer 1.45s infinite;
}

.skeleton-cover {
  aspect-ratio: 1;
}

.skeleton-line {
  width: 100%;
  height: 9px;
}

.skeleton-line.short {
  width: 54%;
}

.empty-state {
  padding: 54px 20px;
  border: 1px dashed rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  color: #747a85;
  text-align: center;
}

.empty-state strong {
  color: #c6cad1;
  font-size: 13px;
}

.empty-state p {
  margin: 8px 0 0;
  font-size: 11px;
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (max-width: 1000px) {
  .quick-grid {
    grid-template-columns: 1fr;
  }

  .home-hero {
    align-items: flex-start;
    flex-direction: column;
    gap: 26px;
  }

  .hero-side {
    padding-left: 0;
  }

  .hero-stat {
    padding-left: 0;
    border-left: 0;
  }
}

@media (max-width: 700px) {
  .hero-content h1 {
    font-size: 34px;
  }

  .playlist-grid {
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    gap: 14px 10px;
  }
}
</style>
