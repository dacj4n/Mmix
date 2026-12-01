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
      windowControls: {
        minimize: () => Promise<void>;
        toggleMaximize: () => Promise<boolean>;
        close: () => Promise<void>;
      };
    };
  }
}

export {};
