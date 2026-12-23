import { contextBridge, ipcRenderer } from 'electron';

const api = {
  getCoreConfig: () =>
    ipcRenderer.invoke('mmix:get-core-config') as Promise<{
      url: string | null;
      token: string | null;
      error: string | null;
    }>,
  getAppInfo: () =>
    ipcRenderer.invoke('mmix:get-app-info') as Promise<{
      version: string;
      platform: string;
      isPackaged: boolean;
    }>,
  pickLocalFolder: () => ipcRenderer.invoke('mmix:pick-local-folder') as Promise<string | null>,
  checkUpdates: () =>
    ipcRenderer.invoke('mmix:check-updates') as Promise<{
      currentVersion: string;
      latestVersion: string | null;
      hasUpdate: boolean;
      releaseUrl: string | null;
      releaseName?: string;
      publishedAt?: string;
      notes?: string;
      checkedAt: string;
      error?: string;
    }>,
  openExternal: (url: string) => ipcRenderer.invoke('mmix:open-external', url) as Promise<boolean>,
  windowControls: {
    minimize: () => ipcRenderer.invoke('mmix:window-minimize') as Promise<void>,
    toggleMaximize: () => ipcRenderer.invoke('mmix:window-toggle-maximize') as Promise<boolean>,
    close: () => ipcRenderer.invoke('mmix:window-close') as Promise<void>,
  },
};

contextBridge.exposeInMainWorld('mmix', api);

export type MmixPreloadApi = typeof api;
