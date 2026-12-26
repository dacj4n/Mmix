import type { FastifyPluginAsync } from 'fastify';
import { MI_DEFAULT_VOLUME } from '@mmix/device-miot';
import { readNumber, readString } from './helpers.js';
import type { DeviceService } from '../services/device-service.js';
import type { XiaomiAuthService } from '../services/xiaomi-auth-service.js';

export function xiaomiRoutes(auth: XiaomiAuthService): FastifyPluginAsync {
  return async (app) => {
    app.post('/auth/xiaomi/qr', async () => auth.createQr());

    app.get('/auth/xiaomi/qr/:sessionId', async (request) => {
      const { sessionId } = request.params as { sessionId: string };
      return auth.pollQr(sessionId);
    });

    app.get('/auth/xiaomi/status', async (request) => {
      const query = request.query as { validate?: unknown } | undefined;
      const validate = query?.validate === '1' || query?.validate === 'true';
      if (validate) {
        await auth.ensureFreshCredentials();
      }
      return auth.status();
    });

    app.post('/auth/xiaomi/logout', async () => {
      auth.logout();
      return { ok: true };
    });
  };
}

export function deviceRoutes(devices: DeviceService): FastifyPluginAsync {
  return async (app) => {
    app.get('/devices', async () => ({ devices: devices.list() }));

    app.get('/devices/last-response', async () => ({ response: devices.lastResponse() }));

    app.post('/devices/refresh', async () => ({ devices: await devices.refresh() }));

    app.get('/devices/:id/status', async (request) => {
      const { id } = request.params as { id: string };
      return devices.status(id);
    });

    app.get('/media/config', async () => devices.mediaConfig());

    app.get('/network/interfaces', async () => ({
      interfaces: devices.listNetworkInterfaces(),
    }));

    app.post('/media/config', async (request) => {
      const body = request.body as { host?: unknown; port?: unknown } | undefined;
      const host = readString(body?.host, 'host');
      const port =
        body?.port === undefined
          ? undefined
          : readNumber(body.port, devices.mediaConfig().port, 1, 65535);
      return devices.updateMediaConfig(host, port);
    });

    app.post('/devices/:id/test-play', async (request) => {
      const { id } = request.params as { id: string };
      return devices.testPlay(id);
    });

    app.post('/devices/:id/stop', async (request) => {
      const { id } = request.params as { id: string };
      await devices.stop(id);
      return { ok: true };
    });

    app.get('/devices/:id/info', async (request) => {
      const { id } = request.params as { id: string };
      return { device: await devices.info(id) };
    });

    app.post('/devices/:id/volume', async (request) => {
      const { id } = request.params as { id: string };
      const body = request.body as { volume?: unknown } | undefined;
      const volume = readNumber(body?.volume, MI_DEFAULT_VOLUME, 0, 100);
      await devices.setVolume(id, volume);
      return { volume };
    });

    app.post('/devices/:id/play', async (request) => {
      const { id } = request.params as { id: string };
      await devices.play(id);
      return { ok: true };
    });

    app.post('/devices/:id/pause', async (request) => {
      const { id } = request.params as { id: string };
      await devices.pause(id);
      return { ok: true };
    });
  };
}
