import { describe, it, expect } from 'vitest';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';

describe('SnarkRecursionOptimizer constructor', () => {
  it('accepts the default and positive integer thresholds', () => {
    expect(() => new SnarkRecursionOptimizer()).not.toThrow();
    for (const threshold of [1, 4, Number.MAX_SAFE_INTEGER]) {
      expect(() => new SnarkRecursionOptimizer(threshold)).not.toThrow();
    }
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '4', null])(
    'rejects invalid recursion threshold %s',
    (bad) => {
      expect(() => new SnarkRecursionOptimizer(bad as never))
        .toThrow('recursionThreshold must be a positive safe integer');
    }
  );
});
