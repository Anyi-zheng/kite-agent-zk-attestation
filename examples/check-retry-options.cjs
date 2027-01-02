#!/usr/bin/env node
/**
 * Validates retry options through executeWithJitterRetry() and prints the
 * normalized defaults plus the worst-case jittered delay for each retry.
 * Requires `npm run build` first so `dist/index.js` is present.
 *
 * Usage:
 *   node examples/check-retry-options.cjs [options.json | -h | --help]
 */
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/check-retry-options.cjs [options.json | -h | --help]',
  '',
  'Without arguments, validates a sample options object and prints its retry schedule.',
  'With a JSON file, expects an object with optional maxRetries, baseDelayMs and',
  'maxDelayMs numeric fields. executeWithJitterRetry validates the bounds before',
  'any operation runs; this example uses a no-op successful operation so no timers',
  'are scheduled.',
].join('\n');

const DEFAULTS = Object.freeze({ maxRetries: 3, baseDelayMs: 200, maxDelayMs: 3000 });
const OPTION_KEYS = Object.keys(DEFAULTS);
const MAX_TIMER_DELAY_MS = 2_147_483_647;
const SAMPLE_OPTIONS = { maxRetries: 4, baseDelayMs: 150, maxDelayMs: 1000 };

function parseRetryOptions(input) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new TypeError('retry options must be a JSON object');
  }
  const unknown = Object.keys(input).filter((key) => !OPTION_KEYS.includes(key));
  if (unknown.length > 0) {
    throw new TypeError(`unknown retry option(s): ${unknown.join(', ')}`);
  }
  const options = {};
  for (const key of OPTION_KEYS) {
    if (input[key] !== undefined) options[key] = input[key];
  }
  return options;
}

function delayCeilingMs(options, attempt) {
  return Math.min(
    options.maxDelayMs,
    MAX_TIMER_DELAY_MS,
    options.baseDelayMs * Math.pow(2, Math.min(attempt, 52))
  );
}

function maxJitteredDelayMs(options, attempt) {
  const ceiling = delayCeilingMs(options, attempt);
  // The implementation waits floor(Math.random() * ceiling) milliseconds, so
  // when ceiling is positive the largest achievable integer is ceil(ceiling) - 1.
  return ceiling > 0 ? Math.ceil(ceiling) - 1 : 0;
}

async function buildRetryOptionsReport(input) {
  const options = parseRetryOptions(input);
  const { executeWithJitterRetry } = require('../dist/index.js');
  // The library validates every numeric option before invoking the operation.
  // A successful no-op therefore validates the options without sleeping.
  await executeWithJitterRetry(() => 'ok', options);

  const normalized = {
    maxRetries: options.maxRetries ?? DEFAULTS.maxRetries,
    baseDelayMs: options.baseDelayMs ?? DEFAULTS.baseDelayMs,
    maxDelayMs: options.maxDelayMs ?? DEFAULTS.maxDelayMs,
  };
  const attemptSchedule = [];
  for (let attempt = 1; attempt <= normalized.maxRetries; attempt++) {
    attemptSchedule.push({
      attempt,
      delayCeilingMs: Math.floor(delayCeilingMs(normalized, attempt)),
      maxJitteredDelayMs: maxJitteredDelayMs(normalized, attempt),
    });
  }
  return { options: normalized, attemptSchedule };
}

async function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (argv.length > 1 || argv[0] === '' || argv[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }

  let input = SAMPLE_OPTIONS;
  if (argv.length === 1) {
    try {
      input = JSON.parse(readFileSync(argv[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read retry options: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 2;
      return;
    }
  }

  try {
    const report = await buildRetryOptionsReport(input);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(`Invalid retry options: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = {
  buildRetryOptionsReport,
  delayCeilingMs,
  maxJitteredDelayMs,
  parseRetryOptions,
};
