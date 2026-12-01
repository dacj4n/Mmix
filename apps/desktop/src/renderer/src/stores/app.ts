import { defineStore } from 'pinia';
import {
  fetchHealth,
  readAppInfo,
  readCoreConfig,
  type AppInfo,
  type CoreConfig,
  type Health,
} from '../services/api';

type AppState = {
  core: CoreConfig | null;
  appInfo: AppInfo | null;
  health: Health | null;
  loading: boolean;
  error: string | null;
};

export const useAppStore = defineStore('app', {
  state: (): AppState => ({
    core: null,
    appInfo: null,
    health: null,
    loading: false,
    error: null,
  }),

  getters: {
    coreOnline: (state): boolean => state.health?.status === 'ok',
    coreUrl: (state): string => state.core?.url ?? '未启动',
  },

  actions: {
    async refresh(): Promise<void> {
      this.loading = true;
      this.error = null;

      try {
        const [core, appInfo] = await Promise.all([readCoreConfig(), readAppInfo()]);
        this.core = core;
        this.appInfo = appInfo;
        this.health = await fetchHealth(core);
      } catch (error) {
        this.health = null;
        this.error = error instanceof Error ? error.message : String(error);
      } finally {
        this.loading = false;
      }
    },
  },
});
