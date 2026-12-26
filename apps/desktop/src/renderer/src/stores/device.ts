import { defineStore } from 'pinia';
import {
  createXiaomiQr,
  getDeviceInfo,
  getDeviceStatus,
  getLastDeviceResponse,
  getMediaConfig,
  getNetworkInterfaces,
  getXiaomiStatus,
  listDevices,
  logoutXiaomi,
  pauseDevice,
  playDevice,
  pollXiaomiQr,
  refreshDevices,
  setDeviceVolume,
  stopDevice,
  testPlayDevice,
  updateMediaConfig,
  type DeviceStatusView,
  type DeviceView,
  type LoginStatus,
  type MediaConfig,
  type MinaDeviceInfo,
  type NetworkInterface,
  type XiaomiQrChallenge,
  type XiaomiStatus,
} from '../services/api';

const DEVICE_VOLUME_KEY = 'mmix.deviceVolume';

function isXiaomiAuthError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('小米账号') || message.includes('MI_ACCOUNT_EXPIRED');
}

function readStoredDeviceVolume(): number {
  try {
    const value = Number(localStorage.getItem(DEVICE_VOLUME_KEY));
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      return Math.round(value);
    }
  } catch {
    /* storage may be unavailable */
  }
  return 30;
}

type DeviceState = {
  xiaomi: XiaomiStatus;
  devices: DeviceView[];
  media: MediaConfig | null;
  networkInterfaces: NetworkInterface[];
  mediaHost: string;
  testingDeviceId: string | null;
  testUrl: string | null;
  qr: XiaomiQrChallenge | null;
  qrStatus: LoginStatus | null;
  qrMessage: string | null;
  selectedDeviceId: string | null;
  deviceInfo: MinaDeviceInfo | null;
  lastResponse: unknown;
  deviceVolume: number;
  loading: boolean;
  error: string | null;
};

export const useDeviceStore = defineStore('device', {
  state: (): DeviceState => ({
    xiaomi: { loggedIn: false },
    devices: [],
    media: null,
    networkInterfaces: [],
    mediaHost: '127.0.0.1',
    testingDeviceId: null,
    testUrl: null,
    qr: null,
    qrStatus: null,
    qrMessage: null,
    selectedDeviceId: null,
    deviceInfo: null,
    lastResponse: null,
    deviceVolume: readStoredDeviceVolume(),
    loading: false,
    error: null,
  }),

  actions: {
    async bootstrap(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const [xiaomi, deviceData, media, network] = await Promise.all([
          getXiaomiStatus(true),
          listDevices(),
          getMediaConfig(),
          getNetworkInterfaces(),
        ]);
        this.xiaomi = xiaomi;
        this.devices = xiaomi.loggedIn ? deviceData.devices : [];
        if (!xiaomi.loggedIn) {
          this.selectedDeviceId = null;
        }
        this.media = media;
        this.networkInterfaces = network.interfaces;
        this.mediaHost = media.host;
        if (!this.selectedDeviceId && this.devices.length > 0) {
          this.selectedDeviceId = this.devices[0]?.id ?? null;
        }
      } catch (error) {
        this.fail(error);
      } finally {
        this.loading = false;
      }
    },

    async syncXiaomiStatus(validate = false): Promise<void> {
      try {
        const status = await getXiaomiStatus(validate);
        const wasLoggedIn = this.xiaomi.loggedIn;
        this.xiaomi = status;
        if (wasLoggedIn && !status.loggedIn) {
          this.devices = [];
          this.selectedDeviceId = null;
          this.deviceInfo = null;
          this.testingDeviceId = null;
          this.testUrl = null;
          this.qr = null;
          this.qrStatus = null;
          this.qrMessage = null;
          this.lastResponse = null;
          this.error = '小米账号登录已失效，请重新扫码登录';
        }
      } catch {
        /* 网络波动时保持当前登录态，等待下次轮询 */
      }
    },

    fail(error: unknown): void {
      this.error = error instanceof Error ? error.message : String(error);
      if (isXiaomiAuthError(error)) {
        void this.syncXiaomiStatus();
      }
    },

    async createQr(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        this.qr = await createXiaomiQr();
        this.qrStatus = 'waiting';
        this.qrMessage = null;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async pollQr(): Promise<boolean> {
      if (!this.qr) {
        return false;
      }
      try {
        const result = await pollXiaomiQr(this.qr.sessionId);
        this.qrStatus = result.status;
        this.qrMessage = result.message ?? null;
        if (result.status === 'confirmed') {
          this.qr = null;
          await this.bootstrap();
          return true;
        }
        return false;
      } catch (error) {
        this.qrStatus = 'error';
        this.qrMessage = error instanceof Error ? error.message : String(error);
        return false;
      }
    },

    async logout(): Promise<void> {
      this.loading = true;
      try {
        await logoutXiaomi();
        this.xiaomi = { loggedIn: false };
        this.devices = [];
        this.selectedDeviceId = null;
        this.deviceInfo = null;
        this.testingDeviceId = null;
        this.testUrl = null;
        this.qr = null;
        this.qrStatus = null;
        this.qrMessage = null;
        this.lastResponse = null;
      } finally {
        this.loading = false;
      }
    },

    async refresh(): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const data = await refreshDevices();
        this.devices = data.devices;
        this.xiaomi = await getXiaomiStatus(true);
      } catch (error) {
        this.fail(error);
      } finally {
        this.loading = false;
      }
    },

    selectDevice(deviceId: string): void {
      this.selectedDeviceId = deviceId;
    },

    async saveMediaConfig(host: string, port?: number): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        this.media = await updateMediaConfig(host, port);
        this.mediaHost = this.media.host;
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async loadLastResponse(): Promise<void> {
      try {
        const result = await getLastDeviceResponse();
        this.lastResponse = result.response;
      } catch {
        this.lastResponse = null;
      }
    },

    async testPlay(deviceId: string): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const result = await testPlayDevice(deviceId);
        this.testingDeviceId = deviceId;
        this.testUrl = result.url;
        await this.loadLastResponse();
        window.setTimeout(() => {
          if (this.testingDeviceId === deviceId) {
            this.testingDeviceId = null;
            this.testUrl = null;
          }
        }, 12_000);
      } catch (error) {
        this.fail(error);
      } finally {
        this.loading = false;
      }
    },

    async stopTest(): Promise<void> {
      if (!this.testingDeviceId) {
        return;
      }
      try {
        await stopDevice(this.testingDeviceId);
      } finally {
        this.testingDeviceId = null;
        this.testUrl = null;
      }
    },

    async identify(deviceId: string): Promise<void> {
      this.loading = true;
      this.error = null;
      try {
        const result = await getDeviceInfo(deviceId);
        this.deviceInfo = result.device;
        this.selectedDeviceId = deviceId;
        const refreshed = await listDevices();
        this.devices = refreshed.devices;
      } catch (error) {
        this.fail(error);
      } finally {
        this.loading = false;
      }
    },

    setVolume(volume: number): void {
      this.deviceVolume = Math.min(100, Math.max(0, Math.round(volume)));
      try {
        localStorage.setItem(DEVICE_VOLUME_KEY, String(this.deviceVolume));
      } catch {
        /* storage may be unavailable */
      }
    },

    async updateVolume(deviceId: string, volume: number): Promise<void> {
      this.setVolume(volume);
      try {
        await setDeviceVolume(deviceId, volume);
      } catch (error) {
        this.fail(error);
      }
    },

    async play(deviceId: string): Promise<void> {
      try {
        await playDevice(deviceId);
      } catch (error) {
        this.fail(error);
      }
    },

    async pause(deviceId: string): Promise<void> {
      try {
        await pauseDevice(deviceId);
      } catch (error) {
        this.fail(error);
      }
    },

    async stop(deviceId: string): Promise<void> {
      try {
        await stopDevice(deviceId);
        this.testingDeviceId = null;
        this.testUrl = null;
      } catch (error) {
        this.fail(error);
      }
    },

    async checkDevice(deviceId: string): Promise<DeviceStatusView | null> {
      try {
        return await getDeviceStatus(deviceId);
      } catch (error) {
        this.fail(error);
        return null;
      }
    },
  },
});
