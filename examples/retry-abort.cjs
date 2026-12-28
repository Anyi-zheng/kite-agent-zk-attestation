#!/usr/bin/env node
/**
 * Demonstrates AbortSignal cancellation with executeWithJitterRetry.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/retry-abort.cjs [-h | --help]
 */
const usage = 'Usage: node examples/retry-abort.cjs [-h | --help]';

async function runDemo() {
  const { executeWithJitterRetry } = require('../dist/index.js');

  // 1. An already-aborted signal prevents the operation from running at all.
  const preController = new AbortController();
  const preReason = new Error('cancelled before start');
  preController.abort(preReason);
  let preAttempts = 0;
  let preAborted;
  try {
    await executeWithJitterRetry(async () => {
      preAttempts++;
      return 'unexpected';
    }, { signal: preController.signal });
    throw new Error('pre-aborted operation unexpectedly succeeded');
  } catch (error) {
    if (error !== preReason) throw error;
    preAborted = { attempts: preAttempts, reason: error.message };
  }

  // 2. Aborting while a retry delay is pending clears the timer and rejects
  //    with the abort reason instead of waiting or trying again.
  const backoffController = new AbortController();
  const backoffReason = new Error('cancelled during backoff');
  let backoffAttempts = 0;
  let abortedDuringBackoff;
  try {
    await executeWithJitterRetry(() => {
      backoffAttempts++;
      // Fire after the retry delay timer is installed.
      setTimeout(() => backoffController.abort(backoffReason), 0);
      throw new Error('transient failure');
    }, {
      maxRetries: 3,
      baseDelayMs: 1000,
      maxDelayMs: 1000,
      signal: backoffController.signal,
    });
    throw new Error('aborted backoff operation unexpectedly succeeded');
  } catch (error) {
    if (error !== backoffReason) throw error;
    abortedDuringBackoff = { attempts: backoffAttempts, reason: error.message };
  }

  // 3. Aborting during a failing in-flight operation reports the abort reason.
  const operationController = new AbortController();
  const operationReason = new Error('cancelled during operation');
  let operationAttempts = 0;
  let abortedDuringOperation;
  try {
    await executeWithJitterRetry(() => {
      operationAttempts++;
      operationController.abort(operationReason);
      throw new Error('transient failure');
    }, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      signal: operationController.signal,
    });
    throw new Error('aborted operation unexpectedly succeeded');
  } catch (error) {
    if (error !== operationReason) throw error;
    abortedDuringOperation = { attempts: operationAttempts, reason: error.message };
  }

  // 4. An active signal still allows normal retries to complete.
  const activeController = new AbortController();
  let activeAttempts = 0;
  const result = await executeWithJitterRetry(() => {
    activeAttempts++;
    if (activeAttempts === 1) throw new Error('transient failure');
    return 'completed with active signal';
  }, {
    maxRetries: 1,
    baseDelayMs: 0,
    maxDelayMs: 0,
    signal: activeController.signal,
  });

  return {
    preAborted,
    abortedDuringBackoff,
    abortedDuringOperation,
    completedWithActiveSignal: { attempts: activeAttempts, result },
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
  } else if (args.length > 0) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    runDemo()
      .then(report => console.log(JSON.stringify(report, null, 2)))
      .catch(error => {
        console.error(`Example failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      });
  }
}

module.exports = { runDemo };
