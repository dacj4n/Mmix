import { join, resolve } from 'node:path';

export type CoreConfig = {
  host: string;
  port: number;
  token: string;
  masterKey: string;
  mediaSecret: string;
  dbPath: string;
  dataDir: string;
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
  const allowedOrigins = (env.MMIX_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    host: env.MMIX_CORE_HOST ?? '127.0.0.1',
    port: parsePort(env.MMIX_CORE_PORT),
    token,
    masterKey,
    mediaSecret: env.MMIX_MEDIA_SECRET ?? token,
    dbPath,
    dataDir,
    allowedOrigins,
    version: env.MMIX_VERSION ?? '0.1.0',
  };
}
