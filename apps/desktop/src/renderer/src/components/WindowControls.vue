<script setup lang="ts">
function minimize(): void {
  void window.mmix.windowControls.minimize();
}

function toggleMaximize(): void {
  void window.mmix.windowControls.toggleMaximize();
}

function close(): void {
  void window.mmix.windowControls.close();
}
</script>

<template>
  <div class="window-controls">
    <button
      class="window-button"
      type="button"
      aria-label="最小化"
      title="最小化"
      @click.stop="minimize"
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path
          d="M2.5 6h7"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>
    </button>
    <button
      class="window-button"
      type="button"
      aria-label="最大化或还原"
      title="最大化或还原"
      @click.stop="toggleMaximize"
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <rect
          x="2.8"
          y="2.8"
          width="6.4"
          height="6.4"
          rx="0.8"
          fill="none"
          stroke="currentColor"
          stroke-width="1.1"
        />
      </svg>
    </button>
    <button
      class="window-button window-button-close"
      type="button"
      aria-label="关闭"
      title="关闭"
      @click.stop="close"
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path
          d="m3 3 6 6M9 3 3 9"
          fill="none"
          stroke="currentColor"
          stroke-width="1.2"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.window-controls {
  display: flex;
  align-items: center;
  gap: 1px;
  margin-left: 4px;
  -webkit-app-region: no-drag;
}

.window-button {
  display: grid;
  width: 34px;
  height: 30px;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #8d939d;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    color 140ms ease;
}

.window-button:hover {
  background: rgba(255, 255, 255, 0.07);
  color: #f1f3f5;
}

.window-button-close:hover {
  background: #c42b1c;
  color: #ffffff;
}
</style>
