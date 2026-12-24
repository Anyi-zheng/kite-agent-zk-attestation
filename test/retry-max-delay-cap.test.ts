import { afterEach, describe, it, expect, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry configured delay cap', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('never schedules above maxDelayMs even when exponential growth is larger', async () => {
    const delays: number[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      delays.push(ms ?? 0);
      fn();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    // Near-maximum jitter makes the exponential term the visible delay without this cap.
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);

    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      if (++attempts < 3) throw new Error('temporary failure');
      return 'ok';
    }, { maxRetries: 2, baseDelayMs: 10_000, maxDelayMs: 25 });

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(delays).toHaveLength(2);
    for (const delay of delays) {
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThanOrEqual(25);
    }
  });

  it('never schedules a positive delay when maxDelayMs is zero', async () => {
    const delays: number[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
      delays.push(ms ?? 0);
      fn();
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout);
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);

    let attempts = 0;
    await executeWithJitterRetry(async () => {
      if (++attempts < 2) throw new Error('temporary failure');
      return 'ok';
    }, { maxRetries: 1, baseDelayMs: 10_000, maxDelayMs: 0 });

    expect(delays).toEqual([0]);
  });
});
