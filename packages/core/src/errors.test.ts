import { describe, expect, it } from 'vitest';
import { AppError, toApiError } from './errors.js';

describe('toApiError', () => {
  it('maps a known AppError', () => {
    const result = toApiError(new AppError('DEVICE_OFFLINE', 'device offline', 409));

    expect(result.statusCode).toBe(409);
    expect(result.body.error.code).toBe('DEVICE_OFFLINE');
    expect(result.body.error.message).toBe('device offline');
  });

  it('hides unknown errors', () => {
    const result = toApiError(new Error('database password leaked'));

    expect(result.statusCode).toBe(500);
    expect(result.body.error.code).toBe('INTERNAL_ERROR');
    expect(result.body.error.message).toBe('Internal server error');
  });
});
