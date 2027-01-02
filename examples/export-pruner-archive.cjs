#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
const { AttestationPrunerDaemon } = require('../dist/index.js');

const usage = [
  'Usage: node examples/export-pruner-archive.cjs [archive.json] [--out <file>]',
  '',
  'Exports pruner archive records as JSON Lines with epochs encoded as canonical',
  'positive decimal strings so uint256 values survive JSON without precision loss.',
  'Without an input file, exports a deterministic sample archive.',
  'With --out, writes the JSONL archive to a file; otherwise prints it to stdout.',
].join('\n');

const CANONICAL_POSITIVE_DECIMAL = /^[1-9][0-9]*$/;
const HEX_BYTES32 = (byte) => `0x${byte.repeat(32)}`;

function sampleRecords() {
  return [
    { agentId: HEX_BYTES32('11'), epoch: 1n, anchoredTimestamp: 1_700_000_000_000, attestationDigest: HEX_BYTES32('aa') },
    { agentId: HEX_BYTES32('11'), epoch: 2n, anchoredTimestamp: 1_700_000_000_100, attestationDigest: HEX_BYTES32('bb') },
    { agentId: HEX_BYTES32('22'), epoch: 1n, anchoredTimestamp: 1_700_000_000_200, attestationDigest: HEX_BYTES32('cc') },
    { agentId: HEX_BYTES32('11'), epoch: 9_007_199_254_740_993n, anchoredTimestamp: 1_700_000_000_300, attestationDigest: HEX_BYTES32('dd') },
  ];
}

function parseArchiveInput(data) {
  if (!Array.isArray(data)) {
    throw new TypeError('archive input must be a JSON array of records');
  }
  return data.map((raw, index) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new TypeError(`record ${index} must be an object`);
    }
    const { agentId, epoch, anchoredTimestamp, attestationDigest } = raw;
    if (typeof epoch !== 'string' || !CANONICAL_POSITIVE_DECIMAL.test(epoch)) {
      throw new TypeError(`record ${index} epoch must be a canonical positive decimal string`);
    }
    return { agentId, epoch: BigInt(epoch), anchoredTimestamp, attestationDigest };
  });
}

function buildDaemon(records) {
  const daemon = new AttestationPrunerDaemon();
  records.forEach((record, index) => {
    try {
      daemon.recordAttestation(record);
    } catch (error) {
      throw new TypeError(`invalid record ${index}: ${error.message}`);
    }
  });
  return daemon;
}

function serializeArchive(daemon) {
  return daemon.getRecords().map((entry) => JSON.stringify({
    agentId: entry.agentId,
    epoch: entry.epoch.toString(10),
    anchoredTimestamp: entry.anchoredTimestamp,
    attestationDigest: entry.attestationDigest,
  }));
}

function parseArgs(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    return { help: true };
  }
  let inputPath;
  let outPath;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--out') {
      if (outPath !== undefined || i + 1 >= args.length) {
        throw new TypeError('--out requires exactly one file path');
      }
      outPath = args[++i];
    } else if (arg.startsWith('-')) {
      throw new TypeError(`Unknown option: ${arg}`);
    } else if (inputPath !== undefined) {
      throw new TypeError('Only one archive input file is supported');
    } else {
      inputPath = arg;
    }
  }
  return { inputPath, outPath };
}

function main(args) {
  let options;
  try {
    options = parseArgs(args);
  } catch (error) {
    console.error(error.message);
    console.error(usage);
    return 2;
  }
  if (options.help) {
    console.log(usage);
    return 0;
  }

  let records;
  if (options.inputPath === undefined) {
    records = sampleRecords();
  } else {
    let data;
    try {
      data = JSON.parse(readFileSync(options.inputPath, 'utf8'));
    } catch (error) {
      console.error(`Unable to read archive: ${error.message}`);
      return 2;
    }
    try {
      records = parseArchiveInput(data);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
  }

  let lines;
  try {
    lines = serializeArchive(buildDaemon(records));
  } catch (error) {
    console.error(error.message);
    return 2;
  }

  if (options.outPath !== undefined) {
    try {
      writeFileSync(options.outPath, lines.length === 0 ? '' : `${lines.join('\n')}\n`);
    } catch (error) {
      console.error(`Unable to write archive: ${error.message}`);
      return 2;
    }
    console.log(`Exported ${lines.length} record(s) to ${options.outPath}`);
  } else if (lines.length > 0) {
    console.log(lines.join('\n'));
  }
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { main, parseArchiveInput, sampleRecords, serializeArchive };
