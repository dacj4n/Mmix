<script setup lang="ts">
import { darkTheme, NConfigProvider } from 'naive-ui';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import logoUrl from './assets/logo.png';
import NowPlaying from './components/NowPlaying.vue';
import PlayerBar from './components/PlayerBar.vue';
import PlayerFeedback from './components/PlayerFeedback.vue';
import QueueDrawer from './components/QueueDrawer.vue';
import WindowControls from './components/WindowControls.vue';
import { useAppStore } from './stores/app';
import { useAuthStore } from './stores/auth';
import { useDeviceStore } from './stores/device';
import { usePlayerStore } from './stores/player';

const appStore = useAppStore();
const auth = useAuthStore();
const device = useDeviceStore();
const player = usePlayerStore();
const route = useRoute();
const mainRef = ref<HTMLElement | null>(null);
// 版本号直接来自 package.json（由主进程 getAppInfo 提供），避免多处手写。
const versionLabel = computed(() => {
  const version = appStore.appInfo?.version;
  // 0.1.0 对外显示为 v0.1；有补丁号时才展示完整三段式。
  return version ? `v${version.replace(/\.0$/, '')}` : '';
});

watch(
  versionLabel,
  (label) => {
    document.title = label ? `Mmix ${label}` : 'Mmix';
  },
  { immediate: true },
);

const scrollbar = reactive({
  visible: false,
  top: 0,
  height: 0,
});
let hideScrollbarTimer: ReturnType<typeof setTimeout> | undefined;
let xiaomiStatusTimer: number | undefined;
let scrollbarDragging = false;
let scrollbarTrackTop = 0;
let scrollbarTrackHeight = 0;

function scheduleHideScrollbar(delay = 900): void {
  clearTimeout(hideScrollbarTimer);
  hideScrollbarTimer = setTimeout(() => {
    if (!scrollbarDragging) {
      scrollbar.visible = false;
    }
  }, delay);
}

function updateScrollbar(): void {
  const element = mainRef.value;
  if (!element) {
    return;
  }

  const maxScroll = element.scrollHeight - element.clientHeight;
  if (maxScroll <= 1) {
    scrollbar.visible = false;
    return;
  }

  const height = Math.max(36, element.clientHeight * (element.clientHeight / element.scrollHeight));
  const top =
    element.getBoundingClientRect().top +
    (element.scrollTop / maxScroll) * (element.clientHeight - height);

  scrollbar.top = top;
  scrollbar.height = height;
}

function handleMainScroll(): void {
  updateScrollbar();
  scrollbar.visible = true;
  scheduleHideScrollbar();
}

function handleGlobalMouseMove(event: MouseEvent): void {
  if (player.nowPlayingOpen || scrollbarDragging) {
    return;
  }
  if (event.clientX >= window.innerWidth - 18) {
    updateScrollbar();
    scrollbar.visible = true;
    scheduleHideScrollbar(1200);
  }
}

function scrollFromPointer(clientY: number): void {
  const element = mainRef.value;
  if (!element) {
    return;
  }

  const maxScroll = element.scrollHeight - element.clientHeight;
  const travel = Math.max(1, scrollbarTrackHeight - scrollbar.height);
  const ratio = (clientY - scrollbarTrackTop - scrollbar.height / 2) / travel;
  element.scrollTop = Math.min(1, Math.max(0, ratio)) * maxScroll;
}

function onScrollbarDrag(event: MouseEvent): void {
  scrollFromPointer(event.clientY);
}

function stopScrollbarDrag(): void {
  scrollbarDragging = false;
  document.removeEventListener('mousemove', onScrollbarDrag);
  document.removeEventListener('mouseup', stopScrollbarDrag);
  scheduleHideScrollbar(600);
}

function startScrollbarDrag(event: MouseEvent): void {
  const element = mainRef.value;
  if (!element) {
    return;
  }

  const rect = element.getBoundingClientRect();
  scrollbarTrackTop = rect.top;
  scrollbarTrackHeight = rect.height;
  scrollbarDragging = true;
  scrollbar.visible = true;
  scrollFromPointer(event.clientY);

  document.addEventListener('mousemove', onScrollbarDrag);
  document.addEventListener('mouseup', stopScrollbarDrag);
}

function updateOnResize(): void {
  updateScrollbar();
}

function isShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.metaKey || event.altKey || isShortcutTarget(event.target)) {
    return;
  }

  switch (event.code) {
    case 'Space':
      event.preventDefault();
      void player.toggle();
      break;
    case 'ArrowLeft':
      event.preventDefault();
      if (event.ctrlKey) {
        void player.previous();
      } else {
        void player.seek(player.positionMs - 5000);
      }
      break;
    case 'ArrowRight':
      event.preventDefault();
      if (event.ctrlKey) {
        void player.next();
      } else {
        void player.seek(player.positionMs + 5000);
      }
      break;
    case 'ArrowUp':
      event.preventDefault();
      void player.setVolume(player.volume + 5);
      break;
    case 'ArrowDown':
      event.preventDefault();
      void player.setVolume(player.volume - 5);
      break;
    case 'KeyM':
      event.preventDefault();
      player.toggleMute();
      break;
    case 'KeyL':
      if (player.track) {
        event.preventDefault();
        player.toggleNowPlaying();
      }
      break;
    case 'Escape':
      if (player.nowPlayingOpen) {
        player.closeNowPlaying();
      } else if (player.queueOpen) {
        player.closeQueue();
      }
      break;
    default:
      break;
  }
}

watch(
  () => route.fullPath,
  () => {
    mainRef.value?.scrollTo({ top: 0 });
    void nextTick(updateScrollbar);
  },
);

function handleWindowFocus(): void {
  void device.syncXiaomiStatus();
}

onMounted(() => {
  window.addEventListener('resize', updateOnResize);
  window.addEventListener('mousemove', handleGlobalMouseMove);
  window.addEventListener('keydown', handleGlobalKeydown);
});

onUnmounted(() => {
  window.removeEventListener('resize', updateOnResize);
  window.removeEventListener('mousemove', handleGlobalMouseMove);
  window.removeEventListener('keydown', handleGlobalKeydown);
  window.removeEventListener('focus', handleWindowFocus);
  document.removeEventListener('mousemove', onScrollbarDrag);
  document.removeEventListener('mouseup', stopScrollbarDrag);
  clearTimeout(hideScrollbarTimer);
  if (xiaomiStatusTimer !== undefined) {
    window.clearInterval(xiaomiStatusTimer);
    xiaomiStatusTimer = undefined;
  }
});

function onHeaderDoubleClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest('a, button, .app-user')) {
    return;
  }
  void window.mmix.windowControls.toggleMaximize();
}

onMounted(() => {
  void appStore.refresh();
  void auth.bootstrap();
  void device.syncXiaomiStatus(true);
  xiaomiStatusTimer = window.setInterval(() => void device.syncXiaomiStatus(), 30_000);
  window.addEventListener('focus', handleWindowFocus);
});
</script>

<template>
  <n-config-provider :theme="darkTheme">
    <div v-if="!auth.initialized" class="boot-screen">
      <img class="boot-mark" :src="logoUrl" alt="Mmix" />
      <p>正在连接 Mmix Core…</p>
    </div>

    <div v-else class="app">
      <header class="app-header" @dblclick="onHeaderDoubleClick">
        <router-link class="app-brand" to="/" aria-label="Mmix 首页">
          <img class="app-logo" :src="logoUrl" alt="Mmix" />
          <span class="app-name">Mmix</span>
          <span v-if="versionLabel" class="app-version">{{ versionLabel }}</span>
        </router-link>

        <div class="app-actions">
          <router-link class="app-action" to="/search" aria-label="搜索">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M10.8 18.1a7.3 7.3 0 1 0 0-14.6 7.3 7.3 0 0 0 0 14.6Zm5.3-1.7 4.4 4.4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
            <span>搜索</span>
          </router-link>
          <router-link class="app-action" to="/local-music" aria-label="本地音乐">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M5 4.5h14v15H5zM9 4.5v15M12 9h4M12 13h4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>本地音乐</span>
          </router-link>
          <router-link class="app-action" to="/devices" aria-label="设备">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M4 7.5h16v11H4zM8 18.5v2M16 18.5v2M8 11h8"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>设备</span>
          </router-link>
          <router-link class="app-action" to="/settings" aria-label="设置">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm8.5 3.5a8.5 8.5 0 0 0-.14-1.48l1.93-1.5-1.8-3.12-2.28.9a8.6 8.6 0 0 0-2.55-1.48L15.2 2.9h-3.6l-.46 2.42A8.6 8.6 0 0 0 8.6 6.8l-2.28-.9-1.8 3.12 1.93 1.5a8.5 8.5 0 0 0 0 2.96l-1.93 1.5 1.8 3.12 2.28-.9c.78.64 1.65 1.14 2.55 1.48l.46 2.42h3.6l.46-2.42a8.6 8.6 0 0 0 2.55-1.48l2.28.9 1.8-3.12-1.93-1.5c.09-.48.14-.97.14-1.48Z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>设置</span>
          </router-link>
          <span v-if="!auth.isLoggedIn" class="local-badge">本地模式</span>
          <router-link v-if="!auth.isLoggedIn" class="login-button" to="/login">
            登录网易云
          </router-link>

          <div v-else class="app-user" :title="auth.user?.displayName ?? '网易云用户'">
            <img v-if="auth.user?.avatarUrl" class="app-avatar" :src="auth.user.avatarUrl" alt="" />
            <span v-else class="app-avatar app-avatar-placeholder">
              {{ (auth.user?.displayName ?? 'M').slice(0, 1) }}
            </span>
            <span class="app-user-name">{{ auth.user?.displayName ?? '网易云用户' }}</span>
          </div>

          <WindowControls />
        </div>
      </header>

      <main
        ref="mainRef"
        class="app-main"
        :class="{ 'has-player': Boolean(player.track) }"
        @scroll.passive="handleMainScroll"
      >
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>

      <div
        v-if="scrollbar.visible && !player.nowPlayingOpen"
        class="floating-scrollbar"
        :style="{ top: `${scrollbar.top}px`, height: `${scrollbar.height}px` }"
        @mousedown.prevent="startScrollbarDrag"
      ></div>

      <PlayerFeedback />
      <transition name="player-slide">
        <PlayerBar v-if="player.track" />
      </transition>
      <transition name="queue-slide">
        <QueueDrawer v-if="player.queueOpen && player.track" />
      </transition>
      <transition name="now-playing-slide">
        <NowPlaying v-if="player.nowPlayingOpen && player.track" />
      </transition>
    </div>
  </n-config-provider>
</template>

<style scoped>
.boot-screen {
  display: grid;
  min-height: 100vh;
  place-items: center;
  gap: 18px;
  color: var(--text-muted);
  font-size: 12px;
}

.boot-mark {
  width: 54px;
  height: 54px;
  border-radius: 15px;
  object-fit: cover;
  box-shadow: 0 10px 30px rgba(56, 189, 248, 0.28);
  animation: boot-breathe 2s ease-in-out infinite;
}

.app {
  display: flex;
  height: 100vh;
  flex-direction: column;
  overflow: hidden;
}

.app-header {
  position: relative;
  z-index: 50;
  display: flex;
  flex: 0 0 64px;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 clamp(20px, 3vw, 44px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  background: rgba(9, 9, 10, 0.72);
  backdrop-filter: blur(22px);
  -webkit-app-region: drag;
}

.app-brand,
.app-actions {
  -webkit-app-region: no-drag;
}

.app-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.app-logo {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  object-fit: cover;
  box-shadow: 0 4px 14px rgba(56, 189, 248, 0.24);
}

.app-name {
  color: #f2f4f6;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.app-version {
  padding: 2px 7px;
  border: 1px solid rgba(56, 189, 248, 0.26);
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.1);
  color: #8fd8ff;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}

.app-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.app-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 10px;
  border-radius: 8px;
  color: #9da3ae;
  font-size: 12px;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}

.app-action:hover {
  background: rgba(255, 255, 255, 0.055);
  color: #f2f4f6;
}

.local-badge {
  margin-left: 8px;
  padding: 5px 9px;
  border: 1px solid rgba(34, 197, 94, 0.2);
  border-radius: 999px;
  background: var(--accent-soft);
  color: #8de8ad;
  font-size: 10px;
  font-weight: 600;
}

.login-button {
  display: inline-flex;
  align-items: center;
  height: 32px;
  margin-left: 8px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--accent);
  color: #07130b;
  font-size: 11px;
  font-weight: 650;
  transition: background-color 150ms ease;
}

.login-button:hover {
  background: var(--accent-hover);
}

.app-user {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 190px;
  margin-left: 8px;
  padding-left: 12px;
  border-left: 1px solid rgba(255, 255, 255, 0.07);
}

.app-avatar {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  border-radius: 50%;
  object-fit: cover;
}

.app-avatar-placeholder {
  display: grid;
  place-items: center;
  background: #24262a;
  color: #c9fcd8;
  font-size: 11px;
  font-weight: 650;
}

.app-user-name {
  overflow: hidden;
  color: #b6bbc5;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-main {
  width: 100%;
  max-width: none;
  min-height: 0;
  flex: 1;
  margin: 0 auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 26px clamp(20px, 3vw, 44px) 56px;
  scrollbar-width: none;
}

.app-main::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.app-main.has-player {
  padding-bottom: 150px;
}

.floating-scrollbar {
  position: fixed;
  right: 4px;
  z-index: 70;
  width: 6px;
  border-radius: 999px;
  background: rgba(190, 197, 208, 0.28);
  box-shadow: 0 0 6px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
  cursor: pointer;
  transition:
    opacity 160ms ease,
    background-color 160ms ease;
}

.floating-scrollbar:hover {
  background: rgba(210, 215, 224, 0.5);
}

.page-enter-active,
.page-leave-active {
  transition:
    opacity 180ms ease,
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.page-enter-from {
  opacity: 0;
  transform: translate3d(0, 8px, 0);
}

.page-leave-to {
  opacity: 0;
  transform: translate3d(0, -4px, 0);
}

.player-slide-enter-active,
.player-slide-leave-active {
  transition:
    opacity 220ms ease,
    transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
}

.player-slide-enter-from,
.player-slide-leave-to {
  opacity: 0;
  transform: translate3d(-50%, 18px, 0);
}

.queue-slide-enter-active,
.queue-slide-leave-active {
  transition:
    opacity 180ms ease,
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.queue-slide-enter-from,
.queue-slide-leave-to {
  opacity: 0;
  transform: translate3d(18px, 0, 0);
}

.now-playing-slide-enter-active,
.now-playing-slide-leave-active {
  transition:
    opacity 280ms ease,
    transform 460ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform;
}

.now-playing-slide-enter-from,
.now-playing-slide-leave-to {
  opacity: 0.96;
  transform: translate3d(0, 100%, 0);
}

@keyframes boot-breathe {
  0%,
  100% {
    box-shadow: 0 0 18px rgba(34, 197, 94, 0.12);
  }
  50% {
    box-shadow: 0 0 34px rgba(34, 197, 94, 0.26);
  }
}

@media (max-width: 700px) {
  .app-action span,
  .app-user-name {
    display: none;
  }

  .app-header {
    height: 58px;
  }
}
</style>
