<script setup lang="ts">
defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  locate: [];
}>();
</script>

<template>
  <transition name="locate">
    <button
      v-if="visible"
      class="locate-button"
      type="button"
      title="定位到正在播放的歌曲"
      aria-label="定位到正在播放的歌曲"
      @click="emit('locate')"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6" />
        <circle cx="12" cy="12" r="2" fill="currentColor" />
        <path
          d="M12 2v3M12 19v3M2 12h3M19 12h3"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
      <span>正在播放</span>
    </button>
  </transition>
</template>

<style scoped>
.locate-button {
  position: fixed;
  right: 28px;
  bottom: 138px;
  z-index: 9550;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(34, 197, 94, 0.28);
  border-radius: 999px;
  background: rgba(20, 30, 24, 0.94);
  color: #9ee7b7;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(14px);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.locate-button:hover {
  background: rgba(28, 48, 35, 0.96);
  color: #d5ffe2;
}

.locate-enter-active,
.locate-leave-active {
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.locate-enter-from,
.locate-leave-to {
  opacity: 0;
  transform: translate3d(0, 8px, 0);
}

@media (max-width: 900px) {
  .locate-button {
    right: 16px;
    bottom: 130px;
  }
}
</style>
