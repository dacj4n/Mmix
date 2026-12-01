import type { FastifyPluginAsync } from 'fastify';
import { MediaTokenError, verifyMediaToken } from '@mmix/media-gateway';
import { createTestToneMp3 } from '../audio/test-tone.js';

export function testToneRoutes(secret: string): FastifyPluginAsync {
  return async (app) => {
    app.get('/media/test-tone/:token', async (request, reply) => {
      const { token } = request.params as { token: string };
      try {
        const payload = verifyMediaToken(token, secret);
        if (payload.trackId !== 'test-tone') {
          throw new MediaTokenError('invalid test media token');
        }
      } catch {
        return reply.code(403).send({ error: 'UNAUTHORIZED', message: '测试媒体地址无效或已过期' });
      }

      const mp3 = createTestToneMp3();
      const range = request.headers.range;
      const match = range?.match(/^bytes=(\d+)-(\d*)$/);

      if (!match) {
        reply.header('Accept-Ranges', 'bytes');
        reply.header('Content-Length', String(mp3.length));
        reply.type('audio/mpeg');
        return reply.send(mp3);
      }

      const start = Math.min(Number(match[1] ?? 0), mp3.length - 1);
      const end = match[2] ? Math.min(Number(match[2]), mp3.length - 1) : mp3.length - 1;
      const chunk = mp3.subarray(start, end + 1);

      reply.code(206);
      reply.header('Accept-Ranges', 'bytes');
      reply.header('Content-Range', `bytes ${start}-${end}/${mp3.length}`);
      reply.header('Content-Length', String(chunk.length));
      reply.type('audio/mpeg');
      return reply.send(chunk);
    });
  };
}
