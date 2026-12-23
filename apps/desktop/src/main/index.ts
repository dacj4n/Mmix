import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const GITHUB_REPO = 'dacj4n/Mmix';
const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;

type UpdateCheckResult = {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string | null;
  releaseName?: string;
  publishedAt?: string;
  notes?: string;
  checkedAt: string;
  error?: string;
};

type GithubRelease = {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  body?: string;
};

type GithubTag = {
  name?: string;
};

function parseSemver(value: string): [number, number, number] | null {
  const match = value
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

function compareSemver(left: [number, number, number], right: [number, number, number]): number {
  for (let index = 0; index < 3; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

function githubHeaders(currentVersion: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': `Mmix/${currentVersion}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function checkGithubTags(
  currentVersion: string,
  current: [number, number, number],
  checkedAt: string,
): Promise<UpdateCheckResult> {
  try {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/tags?per_page=20`, {
      headers: githubHeaders(currentVersion),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        checkedAt,
        error:
          response.status === 404
            ? 'GitHub 上还没有发布版本'
            : `GitHub 返回 HTTP ${response.status}`,
      };
    }
    const tags = (await response.json()) as GithubTag[];
    let latestTag: string | null = null;
    let latest: [number, number, number] | null = null;
    for (const tag of tags) {
      const name = typeof tag.name === 'string' ? tag.name.trim() : '';
      const parsed = parseSemver(name);
      if (!name || !parsed) {
        continue;
      }
      if (!latest || compareSemver(parsed, latest) > 0) {
        latest = parsed;
        latestTag = name;
      }
    }
    if (!latestTag || !latest) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        checkedAt,
        error: 'GitHub 上还没有发布版本',
      };
    }
    return {
      currentVersion,
      latestVersion: latestTag,
      hasUpdate: compareSemver(latest, current) > 0,
      releaseUrl: `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(latestTag)}`,
      checkedAt,
    };
  } catch (error) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: GITHUB_RELEASES_URL,
      checkedAt,
      error:
        error instanceof Error && error.name === 'TimeoutError'
          ? '检查更新超时，请稍后重试'
          : '无法连接 GitHub，请检查网络',
    };
  }
}

async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  const checkedAt = new Date().toISOString();
  const current = parseSemver(currentVersion);
  if (!current) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: GITHUB_RELEASES_URL,
      checkedAt,
      error: `无法解析当前版本号：${currentVersion}`,
    };
  }

  try {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: githubHeaders(currentVersion),
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 404) {
      return checkGithubTags(currentVersion, current, checkedAt);
    }
    if (!response.ok) {
      const detail =
        response.status === 403
          ? 'GitHub API 访问受限，请稍后重试'
          : `GitHub 返回 HTTP ${response.status}`;
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        checkedAt,
        error: detail,
      };
    }

    const release = (await response.json()) as GithubRelease;
    const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
    const latest = parseSemver(tag);
    if (!tag || !latest) {
      return {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        checkedAt,
        error: 'GitHub 返回的版本标签无法解析',
      };
    }

    const releaseUrl =
      typeof release.html_url === 'string' &&
      (release.html_url === `https://github.com/${GITHUB_REPO}` ||
        release.html_url.startsWith(`https://github.com/${GITHUB_REPO}/`))
        ? release.html_url
        : GITHUB_RELEASES_URL;

    return {
      currentVersion,
      latestVersion: tag,
      hasUpdate: compareSemver(latest, current) > 0,
      releaseUrl,
      ...(release.name ? { releaseName: release.name } : {}),
      ...(release.published_at ? { publishedAt: release.published_at } : {}),
      ...(release.body ? { notes: release.body.slice(0, 4000) } : {}),
      checkedAt,
    };
  } catch (error) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: GITHUB_RELEASES_URL,
      checkedAt,
      error:
        error instanceof Error && error.name === 'TimeoutError'
          ? '检查更新超时，请稍后重试'
          : '无法连接 GitHub，请检查网络',
    };
  }
}

function isAllowedExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      (url.pathname === `/${GITHUB_REPO}` || url.pathname.startsWith(`/${GITHUB_REPO}/`))
    );
  } catch {
    return false;
  }
}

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
  ipcMain.handle('mmix:check-updates', () => checkForUpdates());
  ipcMain.handle('mmix:open-external', async (_event, url: unknown) => {
    if (typeof url !== 'string' || url.length > 2048 || !isAllowedExternalUrl(url)) {
      return false;
    }
    await shell.openExternal(url);
    return true;
  });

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
