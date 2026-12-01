<script setup lang="ts">
import { usePlayerStore } from '../stores/player';

const player = usePlayerStore();
</script>

<template>
  <teleport to="body">
    <transition name="feedback">
      <div
        v-if="player.loading || player.error"
        class="player-feedback"
        :class="{ 'is-error': Boolean(player.error) }"
        aria-live="polite"
      >
        <span v-if="player.loading" class="feedback-spinner" aria-hidden="true"></span>
        <span v-else class="feedback-icon" aria-hidden="true">!</span>

        <div class="feedback-copy">
          <strong>{{ player.loading ? '正在准备播放' : '播放失败' }}</strong>
          <p>
            {{ player.loading ? '正在解析网易云播放地址，请稍候…' : player.error }}
          </p>
        </div>

        <button
          v-if="player.error"
          class="feedback-close"
          type="button"
          aria-label="关闭提示"
          @click="player.dismissError()"
        >
          ×
        </button>
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
.player-feedback {
  position: fixed;
  right: 28px;
  bottom: 118px;
  z-index: 10000;
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(420px, calc(100vw - 48px));
  padding: 13px 16px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  background: rgba(22, 22, 24, 0.94);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(18px);
}

.player-feedback.is-error {
  border-color: rgba(255, 110, 90, 0.28);
}

.feedback-spinner {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  border: 2px solid rgba(34, 197, 94, 0.2);
  border-top-color: #22c55e;
  border-radius: 50%;
  animation: feedback-spin 0.8s linear infinite;
}

.feedback-icon {
  display: grid;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 110, 90, 0.14);
  color: #ff8d7e;
  font-size: 12px;
  font-weight: 700;
}

.feedback-copy {
  min-width: 0;
  flex: 1;
}

.feedback-copy strong {
  display: block;
  color: #f0f2f6;
  font-size: 12px;
  font-weight: 600;
}

.feedback-copy p {
  overflow: hidden;
  margin: 4px 0 0;
  color: #9298a6;
  font-size: 11px;
  line-height: 1.5;
  text-overflow: ellipsis;
}

.feedback-close {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #767c8a;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.feedback-close:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #d7dbe4;
}

.feedback-enter-active,
.feedback-leave-active {
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.feedback-enter-from,
.feedback-leave-to {
  opacity: 0;
  transform: translate3d(0, 10px, 0);
}

@keyframes feedback-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
