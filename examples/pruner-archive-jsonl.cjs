#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/pruner-archive-jsonl.cjs [archive.jsonl | -h | --help]',
  '',
  'Without arguments, exports a sample archive to JSONL, reloads it, and prints a summary.',
  'With a JSONL file, loads and validates one archive record per line and prints a summary.',
  'Each line is {"agentId":"0x...","epoch":"<decimal>","anchoredTimestamp":<number>,"attestationDigest":"0x..."};',
  'epoch is a positive decimal string so uint256 values survive JSON without precision loss.',
].join('\n');

const POSITIVE_DECIMAL = /^[1-9][0-9]*$/;
const RECORD_FIELDS = new Set(['agentId', 'epoch', 'anchoredTimestamp', 'attestationDigest']);

function serializeRecord(entry) {
  return JSON.stringify({
    agentId: entry.agentId,
    epoch: entry.epoch.toString(10),
    anchoredTimestamp: entry.anchoredTimestamp,
    attestationDigest: entry.attestationDigest,
  });
}

function toJsonl(entries) {
  return entries.map(serializeRecord).join('\n') + '\n';
}

function parseRecord(line, lineNumber) {
  let raw;
  try {
    raw = JSON.parse(line);
  } catch {
    throw new Error(`line ${lineNumber}: invalid JSON`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`line ${lineNumber}: record must be a JSON object`);
  }
  for (const key of Object.keys(raw)) {
    if (!RECORD_FIELDS.has(key)) {
      throw new Error(`line ${lineNumber}: unknown field ${key}`);
    }
  }
  if (typeof raw.epoch !== 'string' || !POSITIVE_DECIMAL.test(raw.epoch)) {
    throw new Error(`line ${lineNumber}: epoch must be a positive decimal string`);
  }
  return {
    agentId: raw.agentId,
    epoch: BigInt(raw.epoch),
    anchoredTimestamp: raw.anchoredTimestamp,
    attestationDigest: raw.attestationDigest,
  };
}

function loadArchive(text, AttestationPrunerDaemon) {
  const archive = new AttestationPrunerDaemon();
  const lines = text.split(/\r?\n/);
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const entry = parseRecord(line, i + 1);
    try {
      archive.recordAttestation(entry);
    } catch (error) {
      throw new Error(`line ${i + 1}: ${error.message}`);
    }
    count++;
  }
  if (count === 0) {
    throw new Error('archive contains no records');
  }
  return archive;
}

function summarize(archive) {
  const byAgent = new Map();
  for (const entry of archive.getRecords()) {
    const key = entry.agentId.toLowerCase();
    const current = byAgent.get(key);
    if (current === undefined) {
      byAgent.set(key, { count: 1, maxEpoch: entry.epoch });
    } else {
      current.count++;
      if (entry.epoch > current.maxEpoch) current.maxEpoch = entry.epoch;
    }
  }
  const lines = [`Loaded ${archive.getRecordCount()} record(s) for ${byAgent.size} agent(s)`];
  for (const [agentId, { count, maxEpoch }] of [...byAgent].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`${agentId} records=${count} maxEpoch=${maxEpoch.toString(10)}`);
  }
  return lines.join('\n');
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const { AttestationPrunerDaemon } = require('../dist/index.js');
    if (args.length === 0) {
      const source = new AttestationPrunerDaemon();
      const agentA = '0x' + 'aa'.repeat(32);
      const agentB = '0x' + 'bb'.repeat(32);
      const sample = [
        {
          agentId: agentA,
          epoch: 9007199254740992n,
          anchoredTimestamp: 1_700_000_000_000,
          attestationDigest: '0x' + '01'.repeat(32),
        },
        {
          agentId: agentB,
          epoch: 1n,
          anchoredTimestamp: 1_700_000_001_000,
          attestationDigest: '0x' + '02'.repeat(32),
        },
        {
          agentId: '0x' + 'AA'.repeat(32),
          epoch: 9007199254740993n,
          anchoredTimestamp: 1_700_000_002_000,
          attestationDigest: '0x' + '03'.repeat(32),
        },
      ];
      for (const entry of sample) source.recordAttestation(entry);
      const jsonl = toJsonl(source.getRecords());
      const reloaded = loadArchive(jsonl, AttestationPrunerDaemon);
      console.log(`Exported ${source.getRecordCount()} JSONL records`);
      console.log(summarize(reloaded));
    } else {
      const text = readFileSync(args[0], 'utf8');
      const archive = loadArchive(text, AttestationPrunerDaemon);
      console.log(summarize(archive));
    }
  } catch (error) {
    console.error(`Unable to load archive: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
