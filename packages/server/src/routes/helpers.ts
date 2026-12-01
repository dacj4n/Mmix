import { AppError, type PlayMode, type PlaybackTarget } from '@mmix/core';

export function readString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new AppError('INTERNAL_ERROR', `缺少参数: ${field}`, 400);
  }

  return value.trim();
}

export function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function readInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed =
    typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function readNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed =
    typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, parsed));
}

export function readRevision(value: unknown): number {
  const parsed = typeof value === 'number' ? value : NaN;
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new AppError('SESSION_CONFLICT', '缺少合法的 revision', 400);
  }

  return parsed;
}

export function readTarget(value: unknown): PlaybackTarget {
  if (typeof value !== 'object' || value === null) {
    throw new AppError('TARGET_UNAVAILABLE', '缺少播放目标', 400);
  }

  const target = value as { type?: unknown; deviceId?: unknown };
  if (target.type === 'local') {
    return { type: 'local' };
  }

  if (target.type === 'device' && typeof target.deviceId === 'string') {
    return { type: 'device', deviceId: target.deviceId };
  }

  throw new AppError('TARGET_UNAVAILABLE', '播放目标无效', 400);
}

export function readMode(value: unknown, fallback: PlayMode = 'order'): PlayMode {
  return value === 'order' || value === 'loop' || value === 'random' || value === 'single'
    ? value
    : fallback;
}
