#!/usr/bin/env node
const usage = [
  'Usage: node examples/retry-operation.cjs [options]',
  '',
  'Runs a flaky operation through executeWithJitterRetry and prints the outcome.',
  'Options:',
  '  --fail-attempts N   Failures before succeeding (default: 2)',
  '  --max-retries N     Maximum retries after the first attempt (default: 3)',
  '  --base-delay-ms N   Base retry delay in milliseconds (default: 10)',
  '  --max-delay-ms N    Maximum retry delay in milliseconds (default: 50)',
  '  -h, --help          Show this help',
].join('\n');

const VALUE_FLAGS = new Set(['--fail-attempts', '--max-retries', '--base-delay-ms', '--max-delay-ms']);

function parseFlags(argv) {
  if (!Array.isArray(argv)) {
    throw new TypeError('argv must be an array of strings');
  }
  const values = new Map();
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== 'string') {
      throw new TypeError('CLI arguments must be strings');
    }
    if (arg === '-h' || arg === '--help') {
      help = true;
      continue;
    }
    if (!VALUE_FLAGS.has(arg)) {
      throw new Error(`Unknown argument "${arg}"`);
    }
    if (values.has(arg)) {
      throw new Error(`Duplicate option "${arg}"`);
    }
    const next = argv[i + 1];
    if (next === undefined || typeof next !== 'string' || next.startsWith('--')) {
      throw new Error(`Missing value for ${arg}`);
    }
    values.set(arg, next);
    i++;
  }
  return { help, values };
}

function readCount(values, flag, fallback) {
  const raw = values.get(flag);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${flag} must be a non-negative integer`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${flag} must be a non-negative safe integer`);
  }
  return value;
}

function parseArgs(argv) {
  const { help, values } = parseFlags(argv);
  if (help) return { help: true };
  return {
    help: false,
    failAttempts: readCount(values, '--fail-attempts', 2),
    maxRetries: readCount(values, '--max-retries', 3),
    baseDelayMs: readCount(values, '--base-delay-ms', 10),
    maxDelayMs: readCount(values, '--max-delay-ms', 50),
  };
}

async function run(options) {
  const { executeWithJitterRetry } = require('../dist/index.js');
  let attempts = 0;
  return executeWithJitterRetry(() => {
    attempts++;
    if (attempts <= options.failAttempts) {
      throw new Error(`transient failure ${attempts}`);
    }
    return `completed after ${attempts} attempt(s)`;
  }, {
    maxRetries: options.maxRetries,
    baseDelayMs: options.baseDelayMs,
    maxDelayMs: options.maxDelayMs,
  });
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`Invalid arguments: ${error instanceof Error ? error.message : String(error)}`);
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(usage);
    return;
  }
  try {
    console.log(await run(options));
  } catch (error) {
    console.error(`Retry example failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { parseArgs, run };
