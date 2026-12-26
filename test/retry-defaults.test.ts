import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

function mockScheduling(): { delays: number[] } {
  const delays: number[] = [];
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    delays.push(ms ?? 0);
    fn();
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout);
  return { delays };
}

describe('executeWithJitterRetry default options', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('uses three retries and a 200ms base delay when no options are given', async () => {
    const { delays } = mockScheduling();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const failure = new Error('temporary outage');
    let attempts = 0;

    await expect(executeWithJitterRetry(async () => {
      attempts++;
      throw failure;
    })).rejects.toBe(failure);

    expect(attempts).toBe(4);
    expect(delays).toEqual([200, 400, 800]);
  });

  it('caps delays at the default 3000ms maxDelayMs', async () => {
    const { delays } = mockScheduling();
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);

    await expect(executeWithJitterRetry(async () => {
      throw new Error('temporary outage');
    }, { maxRetries: 1, baseDelayMs: 10_000 })).rejects.toThrow('temporary outage');

    expect(delays).toEqual([2999]);
  });
});
