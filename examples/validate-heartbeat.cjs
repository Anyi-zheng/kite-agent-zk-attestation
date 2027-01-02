#!/usr/bin/env node
/**
 * Validates an ActiveSessionHeartbeat JSON payload using the newest generated
 * telemetry module. Requires `npm run build` first so `dist/` is present.
 *
 * Usage:
 *   node examples/validate-heartbeat.cjs [heartbeat.json | -h | --help]
 */
const { readFileSync, readdirSync } = require('node:fs');
const { join, resolve } = require('node:path');

const usage = [
  'Usage: node examples/validate-heartbeat.cjs [heartbeat.json | -h | --help]',
  '',
  'Without arguments, validates the sample heartbeat produced by the newest',
  'generated telemetry module. With a JSON file, validates that heartbeat and',
  'exits 1 when it fails the health threshold.',
].join('\n');

const MODULE_PATTERN = /^active_telemetry_\d{8}_\d{6}\.js$/;

function loadLatestTelemetryModule(distDirectory = resolve(__dirname, '..', 'dist')) {
  const modulesDirectory = join(distDirectory, 'modules');
  let entries;
  try {
    entries = readdirSync(modulesDirectory);
  } catch (error) {
    throw new Error(
      `Built telemetry modules not found in dist/. Run "npm run build" first. (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  const files = entries.filter((name) => MODULE_PATTERN.test(name)).sort();
  if (files.length === 0) {
    throw new Error('No generated telemetry modules found in dist/modules.');
  }
  const moduleFile = files[files.length - 1];
  const telemetry = require(join(modulesDirectory, moduleFile));
  if (typeof telemetry.validateSessionHealth !== 'function') {
    throw new Error(`Telemetry module ${moduleFile} does not export validateSessionHealth.`);
  }
  return telemetry;
}

function readHeartbeat(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read heartbeat JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function main(argv) {
  if (argv.length === 1 && (argv[0] === '-h' || argv[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (argv.length > 1 || (argv.length === 1 && argv[0].startsWith('-'))) {
    console.error(usage);
    return 2;
  }

  let telemetry;
  try {
    telemetry = loadLatestTelemetryModule();
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }

  if (argv.length === 0) {
    const sample = typeof telemetry.recordActiveSession === 'function' ? telemetry.recordActiveSession() : undefined;
    if (!telemetry.validateSessionHealth(sample)) {
      console.error('Generated sample heartbeat failed session health validation');
      return 1;
    }
    console.log('Sample heartbeat is healthy.');
    return 0;
  }

  let heartbeat;
  try {
    heartbeat = readHeartbeat(argv[0]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
  if (!telemetry.validateSessionHealth(heartbeat)) {
    console.error('Heartbeat failed session health validation');
    return 1;
  }
  console.log('Heartbeat is healthy.');
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  loadLatestTelemetryModule,
  main,
  readHeartbeat,
};
