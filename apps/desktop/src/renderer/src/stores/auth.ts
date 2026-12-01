import { defineStore } from 'pinia';
import {
  authMe,
  createNeteaseQr,
  loginWithCookie,
  logoutNetease,
  pollNeteaseQr,
  type LoginPoll,
  type LoginQr,
  type ProviderUser,
} from '../services/api';

type AuthState = {
  user: ProviderUser | null;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  qr: LoginQr | null;
  qrStatus: LoginPoll['status'] | 'idle';
  qrMessage: string;
};

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    user: null,
    loading: false,
    initialized: false,
    error: null,
    qr: null,
    qrStatus: 'idle',
    qrMessage: '',
  }),

  getters: {
    isLoggedIn: (state): boolean => Boolean(state.user),
  },

  actions: {
    async bootstrap(): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        const result = await authMe();
        this.user = result.authenticated ? (result.user ?? null) : null;
        if (result.error) {
          this.error = result.error;
        }
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
        this.user = null;
      } finally {
        this.loading = false;
        this.initialized = true;
      }
    },

    async createQr(): Promise<void> {
      this.loading = true;
      this.error = null;
      this.qrStatus = 'idle';
      this.qrMessage = '';

      try {
        this.qr = await createNeteaseQr();
        this.qrStatus = 'waiting';
        this.qrMessage = '等待扫码';
      } catch (error) {
        this.qr = null;
        this.qrStatus = 'error';
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async pollQr(): Promise<LoginPoll['status']> {
      if (!this.qr || this.qrStatus === 'confirmed') {
        return this.qrStatus === 'confirmed' ? 'confirmed' : 'waiting';
      }

      try {
        const result = await pollNeteaseQr(this.qr.key);
        this.qrStatus = result.status;
        this.qrMessage = result.message ?? '';

        if (result.status === 'confirmed' && result.user) {
          this.user = result.user;
          this.error = null;
        }

        return result.status;
      } catch (error) {
        this.qrStatus = 'error';
        this.error = error instanceof Error ? error.message : String(error);
        return 'error';
      }
    },

    async loginWithCookie(cookie: string): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        const result = await loginWithCookie(cookie);
        if (!result.authenticated || !result.user) {
          throw new Error(result.error ?? 'Cookie 登录失败');
        }

        this.user = result.user;
        this.qr = null;
        this.qrStatus = 'confirmed';
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },

    async logout(): Promise<void> {
      this.loading = true;

      try {
        await logoutNetease();
      } finally {
        this.user = null;
        this.qr = null;
        this.qrStatus = 'idle';
        this.qrMessage = '';
        this.loading = false;
      }
    },
  },
});
