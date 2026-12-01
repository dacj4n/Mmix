import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'mmix-m1-'));
const entry = 'packages/server/dist/index.js';
const token = 'm1-smoke-token-at-least-16-characters';

const child = spawn(process.execPath, [entry], {
  env: {
    ...process.env,
    MMIX_CORE_HOST: '127.0.0.1',
    MMIX_CORE_PORT: '0',
    MMIX_CORE_TOKEN: token,
    MMIX_MASTER_KEY: 'm1-smoke-master-key-at-least-16',
    MMIX_DATA_DIR: dataDir,
    MMIX_DB_PATH: join(dataDir, 'mmix.db'),
    MMIX_ALLOWED_ORIGINS: 'http://localhost:5173',
    MMIX_VERSION: '0.1.0-m1-smoke',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});

let buffer = '';
let finished = false;
let timeout;

function cleanup() {
  if (!finished) {
    finished = true;
    clearTimeout(timeout);
    child.kill();
    rmSync(dataDir, { recursive: true, force: true });
  }
}

async function run(baseUrl) {
  const headers = { Authorization: `Bearer ${token}` };

  const me = await fetch(`${baseUrl}/api/v1/auth/netease/me`, { headers });
  if (!me.ok) {
    throw new Error(`/auth/netease/me returned ${me.status}`);
  }

  const meBody = await me.json();
  if (meBody.authenticated !== false) {
    throw new Error('expected an anonymous account before login');
  }

  const qr = await fetch(`${baseUrl}/api/v1/auth/netease/qr`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
  if (!qr.ok) {
    throw new Error(`/auth/netease/qr returned ${qr.status}`);
  }

  const qrBody = await qr.json();
  if (!qrBody.key || !String(qrBody.image).startsWith('data:image/png;base64,')) {
    throw new Error('invalid QR response');
  }

  const guarded = await fetch(`${baseUrl}/api/v1/playlists`, { headers });
  if (guarded.status !== 401) {
    throw new Error(`expected 401 for anonymous playlists, got ${guarded.status}`);
  }

  console.log(
    JSON.stringify({
      health: 'ok',
      auth: 'anonymous',
      qr: 'created',
      guard: guarded.status,
    }),
  );
}

timeout = setTimeout(() => {
  console.error('M1 smoke test timed out');
  cleanup();
  process.exitCode = 1;
}, 30_000);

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

    const { port } = JSON.parse(line.slice('MMIX_CORE_READY '.length));
    try {
      await run(`http://127.0.0.1:${port}`);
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
