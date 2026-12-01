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
  windowControls: {
    minimize: () => ipcRenderer.invoke('mmix:window-minimize') as Promise<void>,
    toggleMaximize: () => ipcRenderer.invoke('mmix:window-toggle-maximize') as Promise<boolean>,
    close: () => ipcRenderer.invoke('mmix:window-close') as Promise<void>,
  },
};

contextBridge.exposeInMainWorld('mmix', api);

export type MmixPreloadApi = typeof api;
