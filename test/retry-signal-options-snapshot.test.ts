import { describe, expect, it } from 'vitest';
import { executeWithJitterRetry } from '../src/index.js';

describe('executeWithJitterRetry signal option snapshot', () => {
  it('reads the signal getter once and keeps using the captured signal for retries', async () => {
    const controller = new AbortController();
    let signalReads = 0;
    const options = {
      maxRetries: 1,
      baseDelayMs: 0,
      maxDelayMs: 0,
      get signal() {
        signalReads++;
        if (signalReads === 1) return controller.signal;
        const replacement = new AbortController();
        replacement.abort(new Error('late replacement signal'));
        return replacement.signal;
      },
    };

    let attempts = 0;
    const result = await executeWithJitterRetry(async () => {
      attempts++;
      if (attempts === 1) throw new Error('transient failure');
      return 'ok';
    }, options);

    expect(result).toBe('ok');
    expect(attempts).toBe(2);
    expect(signalReads).toBe(1);
  });
});
