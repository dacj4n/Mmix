import type { FastifyRequest } from 'fastify';
import { AppError } from '@mmix/core';

export function createLocalTokenGuard(token: string) {
  return async function localTokenGuard(request: FastifyRequest): Promise<void> {
    const header = request.headers.authorization;
    if (header !== `Bearer ${token}`) {
      throw new AppError('UNAUTHORIZED', 'invalid local access token', 401);
    }
  };
}
