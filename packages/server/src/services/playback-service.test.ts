import { describe, expect, it } from 'vitest';
import { computeNextIndex } from './playback-service.js';

describe('computeNextIndex', () => {
  it('advances in order mode and stops at the end', () => {
    expect(computeNextIndex(0, 3, 'order', 'next')).toBe(1);
    expect(computeNextIndex(2, 3, 'order', 'next')).toBeNull();
  });

  it('wraps in loop mode', () => {
    expect(computeNextIndex(2, 3, 'loop', 'next')).toBe(0);
    expect(computeNextIndex(0, 3, 'loop', 'previous')).toBe(2);
  });

  it('keeps the same index in single mode when ended', () => {
    expect(computeNextIndex(1, 3, 'single', 'ended')).toBe(1);
  });

  it('returns a valid index in random mode', () => {
    const next = computeNextIndex(1, 3, 'random', 'ended');
    expect(next).not.toBeNull();
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).toBeLessThan(3);
  });

  it('handles an empty queue', () => {
    expect(computeNextIndex(0, 0, 'order', 'next')).toBeNull();
  });
});
