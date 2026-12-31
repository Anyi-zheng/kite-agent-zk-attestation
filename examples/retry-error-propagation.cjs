#!/usr/bin/env node
const usage = [
  'Usage: node examples/retry-error-propagation.cjs [-h | --help]',
  '',
  'Runs executeWithJitterRetry against a sample operation that throws a plain',
  'object, showing that retries are bounded and that the exact thrown value',
  'is rethrown when the budget is exhausted or shouldRetry returns false.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { executeWithJitterRetry } = require('../dist/index.js');

  (async () => {
    const failure = { reason: 'temporary failure' };
    let attempts = 0;

    const exhausted = await executeWithJitterRetry(async () => {
      attempts++;
      throw failure;
    }, { maxRetries: 2, baseDelayMs: 0, maxDelayMs: 0 }).then(
      () => null,
      (error) => error
    );
    if (exhausted !== failure || attempts !== 3) {
      throw new Error('Exhausted retries did not rethrow the original value');
    }
    console.log(`Attempts: ${attempts}`);
    console.log(`Rethrown value: ${JSON.stringify(exhausted)}`);

    let predicateAttempts = 0;
    const stopped = await executeWithJitterRetry(async () => {
      predicateAttempts++;
      throw 'temporary-failure';
    }, {
      maxRetries: 3,
      baseDelayMs: 0,
      maxDelayMs: 0,
      shouldRetry: (_error, attempt) => attempt < 2,
    }).then(
      () => null,
      (error) => error
    );
    if (stopped !== 'temporary-failure' || predicateAttempts !== 2) {
      throw new Error('shouldRetry stop did not rethrow the original value');
    }
    console.log(`Attempts before shouldRetry stopped: ${predicateAttempts}`);
    console.log(`Rethrown value: ${stopped}`);
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
