import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '@mmix/core';
import type { AuthService } from '../services/auth-service.js';

export function authRoutes(auth: AuthService): FastifyPluginAsync {
  return async (app) => {
    app.post('/auth/netease/qr', async () => auth.createQr());

    app.get('/auth/netease/qr/:key', async (request) => {
      const { key } = request.params as { key?: string };
      if (!key) {
        throw new AppError('PROVIDER_UNAVAILABLE', '缺少二维码 key', 400);
      }

      return auth.pollQr(key);
    });

    app.get('/auth/netease/me', async () => auth.getMe());

    app.post('/auth/netease/cookie', async (request) => {
      const body = request.body as { cookie?: unknown } | undefined;
      if (typeof body?.cookie !== 'string') {
        throw new AppError('UNAUTHORIZED', '缺少 Cookie', 400);
      }

      const user = await auth.loginWithCookie(body.cookie);
      return { authenticated: true, user };
    });

    app.post('/auth/netease/logout', async () => {
      await auth.logout();
      return { ok: true };
    });
  };
}
