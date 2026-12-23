/// <reference types="vite/client" />

declare global {
  interface Window {
    mmix: {
      getCoreConfig: () => Promise<{
        url: string | null;
        token: string | null;
        error: string | null;
      }>;
      getAppInfo: () => Promise<{
        version: string;
        platform: string;
        isPackaged: boolean;
      }>;
      pickLocalFolder: () => Promise<string | null>;
      checkUpdates: () => Promise<{
        currentVersion: string;
        latestVersion: string | null;
        hasUpdate: boolean;
        releaseUrl: string | null;
        releaseName?: string;
        publishedAt?: string;
        notes?: string;
        checkedAt: string;
        error?: string;
      }>;
      openExternal: (url: string) => Promise<boolean>;
      windowControls: {
        minimize: () => Promise<void>;
        toggleMaximize: () => Promise<boolean>;
        close: () => Promise<void>;
      };
    };
  }
}

export {};
