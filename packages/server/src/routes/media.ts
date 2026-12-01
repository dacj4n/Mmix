import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '@mmix/core';
import type { MediaGateway } from '../services/media-gateway.js';

export function mediaRoutes(media: MediaGateway): FastifyPluginAsync {
  const handler = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const { token } = request.params as { token?: string };
    if (!token) {
      throw new AppError('UNAUTHORIZED', '缺少媒体 token', 400);
    }

    await media.handle(token, request, reply);
  };

  return async (app) => {
    app.get('/media/:token', handler);
  };
}
