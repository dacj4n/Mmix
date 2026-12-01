<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useDeviceStore } from '../stores/device';
import { usePlayerStore } from '../stores/player';
import type { DeviceStatusView } from '../services/api';

const device = useDeviceStore();
const player = usePlayerStore();
const statuses = ref<Record<string, DeviceStatusView>>({});
const stoppedDevices = ref<Set<string>>(new Set());
let pollTimer: number | undefined;

const selectedDevice = computed(
  () => device.devices.find((item) => item.id === device.selectedDeviceId) ?? null,
);

const activeTestStatus = computed(() =>
  device.testingDeviceId ? (statuses.value[device.testingDeviceId] ?? null) : null,
);

const testResult = computed(() => {
  const status = activeTestStatus.value;
  if (!status) {
    return '测试音已下发，等待设备确认…';
  }
  if (status.state === 'error') {
    return `播放失败：${status.errorMessage ?? '设备返回错误'}`;
  }
  const isTestTone = (status.durationMs ?? 0) >= 9000 && (status.durationMs ?? 0) <= 11000;
  if (isTestTone && (status.positionMs ?? 0) > 0) {
    return `播放已确认，进度 ${Math.floor((status.positionMs ?? 0) / 1000)} 秒`;
  }
  return `设备已响应，状态：${status.state}`;
});

function statusLabel(status: string | null): string {
  switch (status) {
    case 'waiting':
      return '等待扫码';
    case 'scanned':
      return '已扫描，等待确认';
    case 'confirmed':
      return '已登录';
    case 'expired':
      return '二维码已过期';
    case 'error':
      return '登录失败';
    default:
      return '未登录';
  }
}

function capabilityLabels(capabilities: Record<string, boolean>): string {
  const labels: Array<[string, string]> = [
    ['playUrl', '直链播放'],
    ['seek', '续播'],
    ['volume', '音量'],
    ['pause', '暂停'],
  ];
  return labels
    .filter(([key]) => capabilities[key])
    .map(([, label]) => label)
    .join(' · ');
}

async function startQr(): Promise<void> {
  stopPolling();
  await device.createQr();
  if (device.qr) {
    pollTimer = window.setInterval(() => void device.pollQr(), 3000);
  }
}

function stopPolling(): void {
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

function onHostChange(event: Event): void {
  const host = (event.target as HTMLSelectElement).value;
  void device.saveMediaConfig(host);
}

function onVolumeChange(event: Event): void {
  const volume = Number((event.target as HTMLInputElement).value);
  if (
    player.session?.targetType === 'device' &&
    player.session.deviceId === device.selectedDeviceId
  ) {
    void player.setVolume(volume);
    return;
  }
  if (selectedDevice.value) {
    void device.updateVolume(selectedDevice.value.id, volume);
  }
}

watch(
  () => device.testingDeviceId,
  (deviceId) => {
    if (deviceId) {
      pollTimer = window.setInterval(() => void check(deviceId), 2000);
      return;
    }
    stopPolling();
  },
);

async function check(deviceId: string): Promise<void> {
  if (stoppedDevices.value.has(deviceId)) {
    return;
  }
  const status = await device.checkDevice(deviceId);
  if (status) {
    statuses.value = { ...statuses.value, [deviceId]: status };
  }
}

async function playSelected(deviceId: string): Promise<void> {
  stoppedDevices.value.delete(deviceId);
  if (player.session?.targetType === 'device' && player.session.deviceId === deviceId) {
    if (!player.playing) {
      await player.toggle();
    }
    return;
  }
  await device.play(deviceId);
}

async function pauseSelected(deviceId: string): Promise<void> {
  if (player.session?.targetType === 'device' && player.session.deviceId === deviceId) {
    if (player.playing) {
      await player.toggle();
    }
    return;
  }
  await device.pause(deviceId);
}

async function testSelected(deviceId: string): Promise<void> {
  stoppedDevices.value.delete(deviceId);
  await device.testPlay(deviceId);
}

async function castCurrentQueue(): Promise<void> {
  if (!device.selectedDeviceId || !player.session) {
    return;
  }
  player.setTarget({ type: 'device', deviceId: device.selectedDeviceId });
  await player.switchTarget({ type: 'device', deviceId: device.selectedDeviceId });
}

onMounted(() => {
  void device.bootstrap();
  if (device.qr) {
    pollTimer = window.setInterval(() => void device.pollQr(), 3000);
  }
});

onUnmounted(stopPolling);
</script>

<template>
  <div class="device-page">
    <section class="page-head">
      <div>
        <p class="eyebrow">DEVICES</p>
        <h2>设备与媒体网关</h2>
        <p>小米账号和设备控制独立于音乐音源；播放队列由 MMIX 统一管理。</p>
      </div>
    </section>

    <p v-if="device.error" class="error-banner">{{ device.error }}</p>

    <div class="device-grid">
      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">XIAOMI ACCOUNT</p>
            <h3>小米账号</h3>
          </div>
          <span class="status-pill" :class="{ online: device.xiaomi.loggedIn }">
            {{ device.xiaomi.loggedIn ? '已连接' : '未连接' }}
          </span>
        </div>

        <template v-if="device.xiaomi.loggedIn">
          <div class="account-info">
            <strong>{{ device.xiaomi.userId }}</strong>
            <span v-if="device.xiaomi.expiresAt">
              Token 有效期至 {{ new Date(device.xiaomi.expiresAt).toLocaleString() }}
            </span>
          </div>
          <button class="secondary-button" type="button" @click="device.logout()">
            退出小米账号
          </button>
        </template>

        <template v-else>
          <div v-if="device.qr" class="qr-area">
            <img :src="device.qr.imageUrl" alt="小米登录二维码" />
            <p>{{ statusLabel(device.qrStatus) }}</p>
            <small v-if="device.qrMessage">{{ device.qrMessage }}</small>
            <a :href="device.qr.loginUrl" target="_blank" rel="noreferrer"
              >打不开二维码？手动登录</a
            >
          </div>
          <div v-else class="login-empty">
            <p>使用小米音乐 App 扫码登录，不保存密码或验证码。</p>
            <button
              class="primary-button"
              type="button"
              :disabled="device.loading"
              @click="startQr"
            >
              获取登录二维码
            </button>
          </div>
        </template>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">MEDIA GATEWAY</p>
            <h3>媒体网关</h3>
          </div>
        </div>

        <template v-if="device.media">
          <div class="media-info">
            <span>监听地址</span>
            <strong>{{ device.media.host }}:{{ device.media.port }}</strong>
          </div>
          <label class="media-select">
            <span>局域网网卡</span>
            <select :value="device.mediaHost" @change="onHostChange">
              <option value="127.0.0.1">127.0.0.1（仅本机）</option>
              <option
                v-for="item in device.networkInterfaces"
                :key="item.address"
                :value="item.address"
              >
                {{ item.address }} · {{ item.name }}
              </option>
            </select>
          </label>
          <div class="media-info">
            <span>媒体基址</span>
            <strong>{{ device.media.baseUrl }}</strong>
          </div>
          <p class="hint">音箱必须能访问此地址。选择局域网 IP 后请放行 Windows 防火墙对应端口。</p>
          <div class="media-actions">
            <a
              class="test-link"
              :href="`${device.media.baseUrl}/api/v1/health`"
              target="_blank"
              rel="noreferrer"
            >
              测试网关连通性 →
            </a>
            <button
              v-if="device.testingDeviceId"
              class="secondary-button small"
              type="button"
              @click="device.stopTest()"
            >
              停止测试音
            </button>
          </div>
          <p v-if="device.testUrl" class="test-url">{{ device.testUrl }}</p>
          <p v-if="device.testingDeviceId" class="test-result">{{ testResult }}</p>
        </template>
        <p v-else class="hint">正在读取媒体网关配置…</p>
      </section>
    </div>

    <section class="panel devices-panel">
      <div class="panel-head">
        <div>
          <p class="eyebrow">MIOT DEVICES</p>
          <h3>小爱音箱</h3>
        </div>
        <button
          class="secondary-button"
          type="button"
          :disabled="device.loading || !device.xiaomi.loggedIn"
          @click="device.refresh()"
        >
          {{ device.loading ? '刷新中…' : '刷新设备' }}
        </button>
      </div>

      <div v-if="device.devices.length === 0" class="empty-state">
        <strong>还没有发现设备</strong>
        <p>登录小米账号后点击“刷新设备”。</p>
      </div>

      <div v-else class="device-list">
        <article
          v-for="item in device.devices"
          :key="item.id"
          class="device-row"
          :class="{ selected: device.selectedDeviceId === item.id }"
          @click="device.selectDevice(item.id)"
        >
          <div class="device-icon">♪</div>
          <div class="device-copy">
            <strong>{{ item.name }}</strong>
            <span>{{ item.model ?? '未知型号' }} · {{ capabilityLabels(item.capabilities) }}</span>
            <small v-if="statuses[item.id]">
              状态：{{ statuses[item.id]?.state }} · 音量：{{ statuses[item.id]?.volume ?? '—' }} ·
              进度：{{ Math.floor((statuses[item.id]?.positionMs ?? 0) / 1000) }}/{{
                Math.floor((statuses[item.id]?.durationMs ?? 0) / 1000)
              }}
            </small>
          </div>
          <div class="device-side">
            <span class="online-dot" :class="{ online: item.online }"></span>
            <button class="secondary-button small" type="button" @click.stop="check(item.id)">
              检测
            </button>
            <button
              class="secondary-button small"
              type="button"
              @click.stop="device.identify(item.id)"
            >
              识别
            </button>
            <button
              class="primary-button small"
              type="button"
              :disabled="device.loading || !item.online"
              @click.stop="testSelected(item.id)"
            >
              测试播放
            </button>
          </div>
        </article>
      </div>
    </section>

    <section v-if="selectedDevice" class="panel control-panel">
      <div class="panel-head">
        <div>
          <p class="eyebrow">DEVICE CONTROL</p>
          <h3>{{ selectedDevice.name }} · 设备控制</h3>
        </div>
        <span class="status-pill" :class="{ online: selectedDevice.online }">
          {{ selectedDevice.online ? '在线' : '离线' }}
        </span>
      </div>

      <div class="volume-control">
        <span>音量</span>
        <input
          type="range"
          min="0"
          max="100"
          :value="device.deviceVolume"
          @input="onVolumeChange"
        />
        <strong>{{ device.deviceVolume }}%</strong>
      </div>

      <div class="control-actions">
        <button class="primary-button" type="button" @click="playSelected(selectedDevice.id)">
          播放
        </button>
        <button class="secondary-button" type="button" @click="pauseSelected(selectedDevice.id)">
          暂停
        </button>
        <button class="secondary-button" type="button" @click="device.identify(selectedDevice.id)">
          识别设备
        </button>
        <button
          class="primary-button"
          type="button"
          :disabled="!player.session"
          @click="castCurrentQueue"
        >
          播放 MMIX 队列到此设备
        </button>
        <button
          v-if="player.session?.targetType === 'device'"
          class="secondary-button"
          type="button"
          @click="player.switchTarget({ type: 'local' })"
        >
          切回本机播放
        </button>
      </div>

      <div v-if="device.deviceInfo" class="device-info">
        <p class="eyebrow">IDENTIFIED DEVICE</p>
        <pre>{{ JSON.stringify(device.deviceInfo, null, 2) }}</pre>
      </div>

      <div v-if="device.lastResponse" class="device-info">
        <p class="eyebrow">LAST UBUS RESPONSE</p>
        <pre>{{ JSON.stringify(device.lastResponse, null, 2) }}</pre>
      </div>
    </section>
  </div>
</template>

<style scoped>
.device-page {
  display: grid;
  min-width: 0;
  max-width: 100%;
  gap: 24px;
}

.page-head p {
  margin: 8px 0 0;
  color: #8b919c;
  font-size: 12px;
}

.error-banner {
  padding: 12px 14px;
  border: 1px solid rgba(255, 100, 100, 0.25);
  border-radius: 9px;
  background: rgba(170, 50, 50, 0.12);
  color: #ffb4b4;
  font-size: 12px;
}

.device-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

.panel {
  min-width: 0;
  max-width: 100%;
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
  font-weight: 650;
}

h2 {
  font-size: 24px;
  letter-spacing: -0.03em;
}

h3 {
  font-size: 16px;
}

.status-pill {
  padding: 5px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  color: #8b919c;
  font-size: 10px;
}

.status-pill.online {
  background: var(--accent-soft);
  color: #8de8ad;
}

.account-info,
.media-info {
  display: grid;
  gap: 4px;
  margin-bottom: 12px;
}

.account-info strong,
.media-info strong {
  color: #e4e7eb;
  font-size: 13px;
}

.account-info span,
.media-info span {
  color: #7d838e;
  font-size: 10px;
}

.qr-area,
.login-empty {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 10px 0;
  text-align: center;
}

.qr-area img {
  width: 180px;
  height: 180px;
  border-radius: 12px;
  background: white;
}

.qr-area p,
.login-empty p,
.hint {
  margin: 0;
  color: #9aa0ab;
  font-size: 12px;
  line-height: 1.7;
}

.qr-area small,
.qr-area a,
.test-link {
  color: #7fcf9a;
  font-size: 11px;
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

.media-select {
  display: grid;
  gap: 6px;
  margin-bottom: 12px;
}

.media-select span {
  color: #7d838e;
  font-size: 10px;
}

.media-select select {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #16171a;
  color: #dfe2e7;
  font-size: 11px;
}

.media-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}

.test-url {
  margin: 10px 0 0;
  overflow-wrap: anywhere;
  color: #717782;
  font-family: 'Cascadia Code', 'Consolas', monospace;
  font-size: 9px;
}

.test-result {
  margin: 8px 0 0;
  color: #9ee7b7;
  font-size: 12px;
  font-weight: 600;
}

.devices-panel {
  min-height: 220px;
}

.empty-state {
  padding: 34px 16px;
  color: #7d838e;
  text-align: center;
}

.device-list {
  display: grid;
  gap: 8px;
}

.device-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.025);
  cursor: pointer;
  transition: background-color 150ms ease;
}

.device-row:hover {
  background: rgba(255, 255, 255, 0.05);
}

.device-row.selected {
  border-color: rgba(34, 197, 94, 0.28);
  background: var(--accent-soft);
}

.device-icon {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border-radius: 10px;
  background: #24262a;
  color: #8de8ad;
  font-size: 17px;
}

.device-copy {
  min-width: 0;
  flex: 1;
}

.device-copy strong,
.device-copy span,
.device-copy small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-copy strong {
  color: #e7e9ec;
  font-size: 13px;
}

.device-copy span,
.device-copy small {
  margin-top: 3px;
  color: #858b96;
  font-size: 10px;
}

.device-side {
  display: flex;
  align-items: center;
  gap: 10px;
}

.online-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #5b606a;
}

.online-dot.online {
  background: var(--accent);
  box-shadow: 0 0 8px rgba(34, 197, 94, 0.6);
}

.control-panel {
  display: grid;
  gap: 16px;
}

.volume-control {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 48px;
  gap: 12px;
  align-items: center;
}

.volume-control span {
  color: #8b919c;
  font-size: 11px;
}

.volume-control input {
  width: 100%;
  accent-color: var(--accent);
}

.volume-control strong {
  color: #dfe2e7;
  font-size: 12px;
  text-align: right;
}

.control-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.device-info {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}

.device-info pre {
  max-width: 100%;
  max-height: 220px;
  margin: 8px 0 0;
  overflow: auto;
  padding: 12px;
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.28);
  color: #9aa0ab;
  font-size: 10px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 900px) {
  .device-grid {
    grid-template-columns: 1fr;
  }
}
</style>
