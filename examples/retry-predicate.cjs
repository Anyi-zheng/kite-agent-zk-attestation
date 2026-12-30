#!/usr/bin/env node
const usage = [
  'Usage: node examples/retry-predicate.cjs [-h | --help]',
  '',
  'Demonstrates executeWithJitterRetry shouldRetry behavior:',
  '  1. retry transient failures with 1-based attempt numbers until success',
  '  2. stop immediately when shouldRetry returns a non-boolean truthy value',
  '  3. discard a shouldRetry exception so the operation error is not masked',
  '  4. await an asynchronous shouldRetry predicate before deciding',
].join('\n');

async function main() {
  const { executeWithJitterRetry } = require('../dist/index.js');
  const options = { maxRetries: 3, baseDelayMs: 0, maxDelayMs: 0 };

  const seenAttempts = [];
  let transientAttempts = 0;
  const transientResult = await executeWithJitterRetry(() => {
    transientAttempts++;
    if (transientAttempts < 3) throw new Error('transient failure');
    return { attempts: transientAttempts };
  }, {
    ...options,
    shouldRetry(error, attempt) {
      seenAttempts.push(attempt);
      return error instanceof Error && error.message === 'transient failure';
    },
  });

  const nonBooleanError = new Error('permanent failure');
  let nonBooleanAttempts = 0;
  let nonBooleanStop;
  try {
    await executeWithJitterRetry(() => {
      nonBooleanAttempts++;
      throw nonBooleanError;
    }, {
      ...options,
      shouldRetry: () => 1,
    });
  } catch (error) {
    nonBooleanStop = {
      attempts: nonBooleanAttempts,
      sameError: error === nonBooleanError,
      message: error.message,
    };
  }

  const originalError = new Error('original operation error');
  let predicateCalls = 0;
  let predicateThrow;
  try {
    await executeWithJitterRetry(() => {
      throw originalError;
    }, {
      ...options,
      shouldRetry() {
        predicateCalls++;
        throw new Error('predicate failure');
      },
    });
  } catch (error) {
    predicateThrow = {
      predicateCalls,
      sameError: error === originalError,
      message: error.message,
    };
  }

  let asyncAttempts = 0;
  const asyncResult = await executeWithJitterRetry(async () => {
    asyncAttempts++;
    if (asyncAttempts < 2) throw 'transient string';
    return 'recovered';
  }, {
    ...options,
    shouldRetry: async (error) => error === 'transient string',
  });

  console.log(JSON.stringify({
    transientRetry: { attempts: transientResult.attempts, seenAttempts },
    nonBooleanStop,
    predicateThrow,
    asyncPredicate: { attempts: asyncAttempts, result: asyncResult },
  }, null, 2));
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  main().catch((error) => {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
