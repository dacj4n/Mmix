import { afterEach, describe, expect, it } from 'vitest';
import type { CoreServer } from './app.js';
import { buildServer } from './app.js';
import type { CoreConfig } from './config.js';

const config: CoreConfig = {
  host: '127.0.0.1',
  port: 0,
  token: 'test-token-at-least-16-characters',
  masterKey: 'test-master-key-at-least-16-characters',
  mediaSecret: 'test-media-secret-at-least-16',
  dbPath: ':memory:',
  dataDir: process.cwd(),
  allowedOrigins: ['http://localhost:5173'],
  version: '0.1.0-test',
};

let server: CoreServer | undefined;

afterEach(async () => {
  await server?.app.close();
  server = undefined;
});

describe('core service', () => {
  it('returns health status', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'GET',
      url: '/api/v1/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'mmix-core',
      database: 'ok',
      version: '0.1.0-test',
    });
  });

  it('allows the local renderer origin for health requests', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'OPTIONS',
      url: '/api/v1/health',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('accepts long media tokens and rejects invalid signatures', async () => {
    server = await buildServer(config);

    const response = await server.app.inject({
      method: 'GET',
      url: `/media/${'a'.repeat(240)}`,
    });

    expect(response.statusCode).toBe(403);
  });
});
