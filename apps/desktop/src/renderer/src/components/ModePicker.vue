<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import type { PlayMode } from '../services/api';
import { usePlayerStore } from '../stores/player';

const player = usePlayerStore();
const open = ref(false);
const root = ref<HTMLElement | null>(null);

const modes: Array<{ value: PlayMode; label: string; hint: string }> = [
  { value: 'order', label: '顺序播放', hint: '播完列表后停止' },
  { value: 'loop', label: '列表循环', hint: '播完列表后从头开始' },
  { value: 'random', label: '随机播放', hint: '按随机顺序播放' },
  { value: 'single', label: '单曲循环', hint: '重复播放当前歌曲' },
];

function selectMode(mode: PlayMode): void {
  void player.setMode(mode);
  open.value = false;
}

function handleDocumentClick(event: MouseEvent): void {
  const target = event.target as Node | null;
  if (target && root.value && !root.value.contains(target)) {
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
});
</script>

<template>
  <div ref="root" class="mode-picker">
    <button
      class="mode-trigger"
      type="button"
      :aria-label="`播放模式：${player.mode}`"
      @click.stop="open = !open"
    >
      <svg
        v-if="player.mode === 'order'"
        viewBox="0 0 24 24"
        width="17"
        height="17"
        aria-hidden="true"
      >
        <path
          d="M4 7h11M4 12h11M4 17h7M18 15l3 3-3 3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <svg
        v-else-if="player.mode === 'loop'"
        viewBox="0 0 24 24"
        width="17"
        height="17"
        aria-hidden="true"
      >
        <path
          d="M4 9V8a3 3 0 0 1 3-3h10l-2-2m2 2-2 2M20 15v1a3 3 0 0 1-3 3H7l2 2m-2-2 2-2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <svg
        v-else-if="player.mode === 'random'"
        viewBox="0 0 24 24"
        width="17"
        height="17"
        aria-hidden="true"
      >
        <path
          d="M4 7h3c4 0 4 10 9 10h4M17 14l3 3-3 3M4 17h3c1.3 0 2.3-.8 3.2-1.9M14 8.8C15 7.7 16 7 17 7h3M17 4l3 3-3 3"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
        <path
          d="M4 9V8a3 3 0 0 1 3-3h10l-2-2m2 2-2 2M20 15v1a3 3 0 0 1-3 3H7l2 2m-2-2 2-2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <text x="12" y="16" text-anchor="middle" font-size="8" fill="currentColor">1</text>
      </svg>
      <span>{{ modes.find((mode) => mode.value === player.mode)?.label ?? '顺序播放' }}</span>
    </button>

    <transition name="mode-menu">
      <div v-if="open" class="mode-menu">
        <p class="mode-menu-title">播放模式</p>
        <button
          v-for="mode in modes"
          :key="mode.value"
          class="mode-option"
          :class="{ 'is-active': mode.value === player.mode }"
          type="button"
          @click.stop="selectMode(mode.value)"
        >
          <span class="mode-check">{{ mode.value === player.mode ? '✓' : '' }}</span>
          <span class="mode-copy">
            <strong>{{ mode.label }}</strong>
            <small>{{ mode.hint }}</small>
          </span>
        </button>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.mode-picker {
  position: relative;
}

.mode-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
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

.mode-trigger:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #ffffff;
}

.mode-menu {
  position: absolute;
  right: 0;
  bottom: 40px;
  z-index: 9500;
  width: 210px;
  padding: 8px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 12px;
  background: rgba(20, 21, 23, 0.97);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.48);
  backdrop-filter: blur(18px);
}

.mode-menu-title {
  margin: 4px 8px 8px;
  color: #7d838e;
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.12em;
}

.mode-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms ease;
}

.mode-option:hover {
  background: rgba(255, 255, 255, 0.055);
}

.mode-option.is-active {
  background: rgba(34, 197, 94, 0.09);
}

.mode-check {
  width: 14px;
  color: var(--accent);
  font-size: 12px;
}

.mode-copy {
  min-width: 0;
}

.mode-copy strong,
.mode-copy small {
  display: block;
}

.mode-copy strong {
  color: #e7e9ec;
  font-size: 12px;
  font-weight: 550;
}

.mode-copy small {
  margin-top: 3px;
  color: #7d838e;
  font-size: 10px;
}

.mode-menu-enter-active,
.mode-menu-leave-active {
  transition:
    opacity 150ms ease,
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.mode-menu-enter-from,
.mode-menu-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
