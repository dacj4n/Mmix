import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type CoreConfig = {
  host: string;
  port: number;
  token: string;
  masterKey: string;
  mediaSecret: string;
  mediaHost: string;
  mediaPort: number;
  dbPath: string;
  dataDir: string;
  musicDir: string;
  allowedOrigins: string[];
  version: string;
};

function parsePort(value: string | undefined): number {
  if (value === undefined || value === '') {
    return 0;
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`invalid MMIX_CORE_PORT: ${value}`);
  }

  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CoreConfig {
  const token = env.MMIX_CORE_TOKEN;
  if (!token || token.length < 16) {
    throw new Error('MMIX_CORE_TOKEN is required and must be at least 16 characters');
  }

  const masterKey = env.MMIX_MASTER_KEY;
  if (!masterKey || masterKey.length < 16) {
    throw new Error('MMIX_MASTER_KEY is required and must be at least 16 characters');
  }

  const dataDir = resolve(env.MMIX_DATA_DIR ?? join(process.cwd(), 'data'));
  const dbPath = env.MMIX_DB_PATH ?? join(dataDir, 'mmix.db');
  const mediaConfigPath = join(dataDir, 'media-config.json');
  let persistedMedia: { host?: string; port?: number } = {};
  if (existsSync(mediaConfigPath)) {
    try {
      persistedMedia = JSON.parse(readFileSync(mediaConfigPath, 'utf8')) as {
        host?: string;
        port?: number;
      };
    } catch {
      persistedMedia = {};
    }
  }
  const allowedOrigins = (env.MMIX_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const mediaHost = env.MMIX_MEDIA_HOST ?? persistedMedia.host ?? '127.0.0.1';
  const isLoopbackMedia = mediaHost === '127.0.0.1' || mediaHost === 'localhost';

  return {
    host: env.MMIX_CORE_HOST ?? (isLoopbackMedia ? '127.0.0.1' : '0.0.0.0'),
    port: parsePort(env.MMIX_CORE_PORT) || persistedMedia.port || 0,
    token,
    masterKey,
    mediaSecret: env.MMIX_MEDIA_SECRET ?? token,
    mediaHost,
    mediaPort: env.MMIX_MEDIA_PORT ? parsePort(env.MMIX_MEDIA_PORT) : (persistedMedia.port ?? 0),
    dbPath,
    dataDir,
    musicDir:
      env.MMIX_MUSIC_DIR ?? join(process.env.USERPROFILE ?? process.env.HOME ?? dataDir, 'Music'),
    allowedOrigins,
    version: env.MMIX_VERSION ?? '0.1.0',
  };
}
