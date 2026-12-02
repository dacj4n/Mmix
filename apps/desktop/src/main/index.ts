import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

type CoreConfigPayload = {
  url: string | null;
  token: string | null;
  error: string | null;
};

type CoreRuntime = {
  child: ChildProcess;
  url: string;
  token: string;
};

let mainWindow: BrowserWindow | null = null;
let coreRuntime: CoreRuntime | null = null;
let coreConfig: CoreConfigPayload = { url: null, token: null, error: null };

function serverDirPath(): string {
  return join(process.resourcesPath, 'server');
}

function serverEntryPath(): string {
  if (app.isPackaged) {
    return join(serverDirPath(), 'index.cjs');
  }

  return resolve(app.getAppPath(), '../../packages/server/dist/index.js');
}

/**
 * 打包后直接复用 Electron 自带的 Node 运行时（ELECTRON_RUN_AS_NODE），
 * 这样安装包既不需要额外附带 node.exe，也不会和系统 Node 版本冲突。
 */
function coreLauncher(): { command: string; env: NodeJS.ProcessEnv } {
  if (app.isPackaged) {
    return {
      command: process.execPath,
      env: {
        ELECTRON_RUN_AS_NODE: '1',
        MMIX_MIGRATIONS_DIR: join(serverDirPath(), 'migrations'),
      },
    };
  }

  return { command: process.env.MMIX_NODE_BINARY ?? 'node', env: {} };
}

function loadMasterKey(): string {
  const keyFile = join(app.getPath('userData'), 'master.key');

  if (existsSync(keyFile) && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(readFileSync(keyFile));
    } catch (error) {
      console.warn('[mmix] failed to decrypt master key, generating a new one', error);
    }
  }

  const key = randomBytes(32).toString('base64');
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(keyFile, safeStorage.encryptString(key), { mode: 0o600 });
  } else {
    console.warn('[mmix] safeStorage is unavailable; login state will not survive restart');
  }

  return key;
}

function startCore(): Promise<CoreRuntime> {
  return new Promise((resolvePromise, rejectPromise) => {
    const entry = serverEntryPath();
    if (!existsSync(entry)) {
      rejectPromise(
        new Error(`Core Service entry not found: ${entry}\nRun "pnpm build:packages" first.`),
      );
      return;
    }

    const token = randomBytes(32).toString('hex');
    const rendererUrl = process.env.ELECTRON_RENDERER_URL;
    const rendererOrigin = rendererUrl ? new URL(rendererUrl).origin : 'http://localhost:5173';
    const launcher = coreLauncher();
    const child = spawn(launcher.command, [entry], {
      env: {
        ...process.env,
        ...launcher.env,
        MMIX_CORE_PORT: '0',
        MMIX_CORE_TOKEN: token,
        MMIX_MASTER_KEY: loadMasterKey(),
        MMIX_DATA_DIR: app.getPath('userData'),
        MMIX_DB_PATH: join(app.getPath('userData'), 'mmix.db'),
        MMIX_MUSIC_DIR: app.getPath('music'),
        MMIX_ALLOWED_ORIGINS: `${rendererOrigin},http://127.0.0.1:5173,null`,
        MMIX_VERSION: app.getVersion(),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let settled = false;
    let stdoutBuffer = '';
    const timeout = setTimeout(() => {
      fail(new Error('Core Service startup timed out after 20 seconds'));
    }, 20_000);

    const fail = (error: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      child.kill();
      rejectPromise(error);
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('MMIX_CORE_READY ')) {
          continue;
        }

        try {
          const payload = JSON.parse(line.slice('MMIX_CORE_READY '.length)) as { port: number };
          if (!Number.isInteger(payload.port) || payload.port <= 0) {
            throw new Error('invalid core port');
          }

          settled = true;
          clearTimeout(timeout);
          resolvePromise({
            child,
            url: `http://127.0.0.1:${payload.port}`,
            token,
          });
        } catch (error) {
          fail(error instanceof Error ? error : new Error('invalid core handshake'));
        }
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      console.error('[mmix-core]', chunk.toString('utf8').trim());
    });

    child.once('error', (error) => {
      fail(error);
    });

    child.once('exit', (code) => {
      if (!settled) {
        fail(new Error(`Core Service exited before ready (code ${String(code)})`));
      }
    });
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#09090a',
    title: 'Mmix',
    show: false,
    frame: false,
    autoHideMenuBar: true,
    resizable: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.setMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function registerIpc(): void {
  ipcMain.handle('mmix:get-core-config', () => coreConfig);
  ipcMain.handle('mmix:get-app-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('mmix:pick-local-folder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: '选择本地音乐文件夹',
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle('mmix:window-minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });
  ipcMain.handle('mmix:window-toggle-maximize', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) {
      return false;
    }
    if (window.isMaximized()) {
      window.unmaximize();
      return false;
    }
    window.maximize();
    return true;
  });
  ipcMain.handle('mmix:window-close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });
}

function stopCore(): void {
  if (coreRuntime?.child && !coreRuntime.child.killed) {
    coreRuntime.child.kill();
  }
  coreRuntime = null;
}

app.setName('Mmix');
app.setAppUserModelId('com.mmix.app');
Menu.setApplicationMenu(null);

app.whenReady().then(async () => {
  try {
    coreRuntime = await startCore();
    coreConfig = { url: coreRuntime.url, token: coreRuntime.token, error: null };
    registerIpc();
    createWindow();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    coreConfig = { url: null, token: null, error: message };
    registerIpc();
    dialog.showErrorBox('Mmix 启动失败', message);
    app.quit();
  }
});

app.on('before-quit', () => {
  stopCore();
});

app.on('window-all-closed', () => {
  app.quit();
});
