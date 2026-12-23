<script setup lang="ts">
import { computed, ref } from 'vue';
import { useAppStore } from '../stores/app';

type UpdateResult = Awaited<ReturnType<typeof window.mmix.checkUpdates>>;

const repoUrl = 'https://github.com/dacj4n/Mmix';
const releasesUrl = 'https://github.com/dacj4n/Mmix/releases';

const appStore = useAppStore();
const checking = ref(false);
const error = ref<string | null>(null);
const result = ref<UpdateResult | null>(null);

function formatVersion(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return `v${value.trim().replace(/^v/i, '').replace(/\.0$/, '')}`;
}

const currentVersionLabel = computed(() => formatVersion(appStore.appInfo?.version) || '—');

const platformLabel = computed(() => {
  switch (appStore.appInfo?.platform) {
    case 'win32':
      return 'Windows';
    case 'darwin':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return appStore.appInfo?.platform ?? '';
  }
});

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('zh-CN', { hour12: false });
}

async function checkForUpdates(): Promise<void> {
  checking.value = true;
  error.value = null;
  try {
    const next = await window.mmix.checkUpdates();
    result.value = next;
    error.value = next.error ?? null;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
    result.value = null;
  } finally {
    checking.value = false;
  }
}

async function openLink(url: string | null | undefined): Promise<void> {
  if (!url) {
    return;
  }
  await window.mmix.openExternal(url);
}
</script>

<template>
  <div class="settings-page">
    <section class="page-head">
      <div>
        <p class="eyebrow">SETTINGS</p>
        <h2>设置</h2>
        <p>查看当前版本，从 GitHub 检查更新并管理项目链接。</p>
      </div>
    </section>

    <div class="settings-grid">
      <section class="panel update-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">VERSION &amp; UPDATES</p>
            <h3>版本与更新</h3>
          </div>
          <span class="version-pill">{{ currentVersionLabel }}</span>
        </div>

        <div class="version-row">
          <div class="version-copy">
            <strong>Mmix {{ currentVersionLabel }}</strong>
            <span>
              {{ platformLabel || '未知平台' }} · 更新源：GitHub Releases（dacj4n/Mmix）
            </span>
          </div>
          <button
            class="primary-button"
            type="button"
            :disabled="checking"
            @click="checkForUpdates"
          >
            {{ checking ? '正在检查…' : '检查更新' }}
          </button>
        </div>

        <p v-if="error" class="error-banner">{{ error }}</p>

        <div
          v-if="result && !result.error"
          class="result-card"
          :class="{ 'has-update': result.hasUpdate }"
        >
          <template v-if="result.hasUpdate">
            <div class="result-head">
              <strong>发现新版本 {{ formatVersion(result.latestVersion) }}</strong>
              <span v-if="result.publishedAt">{{ formatTime(result.publishedAt) }}</span>
            </div>
            <p>
              当前版本为 {{ formatVersion(result.currentVersion) }}，新版本已在 GitHub
              发布，可以前往下载。
            </p>
            <pre v-if="result.notes" class="release-notes">{{ result.notes }}</pre>
            <div class="result-actions">
              <button class="primary-button" type="button" @click="openLink(result.releaseUrl)">
                前往 GitHub 下载
              </button>
            </div>
          </template>
          <template v-else>
            <div class="result-head">
              <strong>当前已是最新版本</strong>
              <span v-if="result.latestVersion">
                GitHub 最新：{{ formatVersion(result.latestVersion) }}
              </span>
            </div>
            <p>已与 GitHub 上最新的版本标签同步，检查时间 {{ formatTime(result.checkedAt) }}。</p>
          </template>
        </div>

        <div v-if="result?.error" class="result-actions">
          <button
            class="secondary-button"
            type="button"
            @click="openLink(result.releaseUrl || releasesUrl)"
          >
            打开 GitHub Releases
          </button>
        </div>

        <p class="hint">
          检查更新只会读取 GitHub 公开的 Release / Tag 信息，不会上传任何本地数据。
        </p>
      </section>

      <aside class="panel about-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">ABOUT</p>
            <h3>关于 Mmix</h3>
          </div>
        </div>

        <p class="about-copy">
          Mmix 是一个本地优先的个人音乐中枢，支持把网易云音乐、本地音乐投放到小爱音箱播放。
        </p>

        <div class="link-list">
          <button class="link-row" type="button" @click="openLink(repoUrl)">
            <span>
              <strong>GitHub 仓库</strong>
              <small>dacj4n/Mmix</small>
            </span>
            <em>打开 ↗</em>
          </button>
          <button class="link-row" type="button" @click="openLink(releasesUrl)">
            <span>
              <strong>发布版本</strong>
              <small>下载安装包与便携版</small>
            </span>
            <em>打开 ↗</em>
          </button>
        </div>

        <div class="meta-list">
          <div class="meta-row">
            <span>版本</span>
            <strong>{{ currentVersionLabel }}</strong>
          </div>
          <div class="meta-row">
            <span>运行平台</span>
            <strong>{{ platformLabel || '—' }}</strong>
          </div>
          <div class="meta-row">
            <span>Core Service</span>
            <strong :class="{ online: appStore.coreOnline }">
              {{ appStore.coreOnline ? '运行中' : '离线' }}
            </strong>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.settings-page {
  display: grid;
  gap: 24px;
}

.page-head p {
  margin: 8px 0 0;
  color: #8b919c;
  font-size: 12px;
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

.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  align-items: start;
  gap: 18px;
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

.version-pill {
  padding: 4px 10px;
  border: 1px solid rgba(56, 189, 248, 0.26);
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.1);
  color: #8fd8ff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.version-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.025);
}

.version-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.version-copy strong {
  color: #f1f3f5;
  font-size: 15px;
  letter-spacing: 0.02em;
}

.version-copy span {
  color: #858b96;
  font-size: 11px;
}

.primary-button,
.secondary-button {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
}

.primary-button {
  border: 0;
  background: var(--accent);
  color: #07130b;
  font-weight: 650;
}

.primary-button:hover:not(:disabled) {
  background: var(--accent-hover);
}

.secondary-button {
  border: 1px solid var(--border);
  background: transparent;
  color: #b0b5bf;
}

.secondary-button:hover {
  background: rgba(255, 255, 255, 0.055);
  color: #f2f4f6;
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.error-banner {
  margin: 14px 0 0;
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(170, 50, 50, 0.12);
  color: #ffb4b4;
  font-size: 12px;
}

.result-card {
  display: grid;
  gap: 10px;
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.022);
}

.result-card.has-update {
  border-color: rgba(34, 197, 94, 0.28);
  background: rgba(34, 197, 94, 0.07);
}

.result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.result-head strong {
  color: #eef1f4;
  font-size: 13px;
}

.result-head span {
  color: #858b96;
  font-size: 11px;
}

.result-card p {
  margin: 0;
  color: #a7adb8;
  font-size: 12px;
  line-height: 1.6;
}

.release-notes {
  max-height: 180px;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.22);
  color: #b7bdc8;
  font-family: inherit;
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  -webkit-user-select: text;
  user-select: text;
}

.result-actions {
  display: flex;
  justify-content: flex-start;
  margin-top: 12px;
}

.result-card .result-actions {
  margin-top: 2px;
}

.hint {
  margin: 14px 0 0;
  color: #6f7581;
  font-size: 11px;
  line-height: 1.6;
}

.about-copy {
  margin: 0 0 16px;
  color: #9aa0ab;
  font-size: 12px;
  line-height: 1.7;
}

.link-list {
  display: grid;
  gap: 8px;
  margin-bottom: 18px;
}

.link-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 11px 12px;
  border: 0;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 150ms ease;
}

.link-row:hover {
  background: rgba(255, 255, 255, 0.06);
}

.link-row span {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.link-row strong {
  color: #e2e5ea;
  font-size: 12px;
}

.link-row small {
  color: #7f8591;
  font-size: 10px;
}

.link-row em {
  color: #8de8ad;
  font-size: 10px;
  font-style: normal;
}

.meta-list {
  display: grid;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 11px;
}

.meta-row span {
  color: #858b96;
}

.meta-row strong {
  color: #c3c8d1;
  font-weight: 600;
}

.meta-row strong.online {
  color: #8de8ad;
}

@media (max-width: 1080px) {
  .settings-grid {
    grid-template-columns: 1fr;
  }
}
</style>
