import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'mmix-smoke-'));
const entry = 'packages/server/dist/index.js';
const token = 'smoke-token-at-least-16-characters';

const child = spawn(process.execPath, [entry], {
  env: {
    ...process.env,
    MMIX_CORE_HOST: '127.0.0.1',
    MMIX_CORE_PORT: '0',
    MMIX_CORE_TOKEN: token,
    MMIX_MASTER_KEY: 'smoke-master-key-at-least-16-characters',
    MMIX_MEDIA_HOST: '127.0.0.1',
    MMIX_DATA_DIR: dataDir,
    MMIX_DB_PATH: join(dataDir, 'mmix.db'),
    MMIX_ALLOWED_ORIGINS: 'http://localhost:5173',
    MMIX_VERSION: '0.1.0-smoke',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});

let buffer = '';
let finished = false;
let removed = false;

function removeDataDir() {
  if (removed) {
    return;
  }
  try {
    rmSync(dataDir, { recursive: true, force: true });
    removed = true;
  } catch {
    setTimeout(removeDataDir, 100);
  }
}

function cleanup() {
  if (!finished) {
    finished = true;
    clearTimeout(timeout);
    child.kill();
    child.once('exit', removeDataDir);
    setTimeout(removeDataDir, 1500);
  }
}

const timeout = setTimeout(() => {
  console.error('smoke test timed out waiting for MMIX_CORE_READY');
  cleanup();
  process.exitCode = 1;
}, 20_000);

child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk);
});

child.stdout.on('data', async (chunk) => {
  buffer += chunk.toString('utf8');
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop() ?? '';

  for (const line of lines) {
    if (!line.startsWith('MMIX_CORE_READY ')) {
      continue;
    }

    try {
      const { port } = JSON.parse(line.slice('MMIX_CORE_READY '.length));
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
      const payload = await response.json();

      if (!response.ok || payload.status !== 'ok' || payload.database !== 'ok') {
        throw new Error(`unexpected health response: ${JSON.stringify(payload)}`);
      }

      console.log(
        JSON.stringify({
          port,
          status: payload.status,
          database: payload.database,
          version: payload.version,
        }),
      );
      cleanup();
      process.exitCode = 0;
    } catch (error) {
      console.error(error);
      cleanup();
      process.exitCode = 1;
    }
  }
});

child.on('exit', (code) => {
  if (!finished) {
    console.error(`core exited unexpectedly with code ${code}`);
    cleanup();
    process.exitCode = 1;
  }
});
