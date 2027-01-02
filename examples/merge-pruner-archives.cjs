const { readFileSync } = require('node:fs');
const { AttestationPrunerDaemon } = require('../dist/index.js');

const usage = 'Usage: node examples/merge-pruner-archives.cjs [archive-a.jsonl archive-b.jsonl | -h | --help]';
const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const EPOCH = /^[1-9][0-9]*$/;
const MAX_EPOCH = 2n ** 256n - 1n;
const FIELDS = new Set(['agentId', 'epoch', 'anchoredTimestamp', 'attestationDigest']);

function inputError(message, exitCode) {
  const error = new Error(message);
  error.exitCode = exitCode;
  return error;
}

function parseRecord(line, source) {
  let raw;
  try {
    raw = JSON.parse(line);
  } catch (error) {
    throw inputError(`${source}: invalid JSON (${error.message})`, 2);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw inputError(`${source}: record must be a JSON object`, 1);
  }
  for (const key of Object.keys(raw)) {
    if (!FIELDS.has(key)) {
      throw inputError(`${source}: unknown field "${key}"`, 1);
    }
  }
  if (typeof raw.agentId !== 'string' || !HEX32.test(raw.agentId)) {
    throw inputError(`${source}: agentId must be a 32-byte hex string`, 1);
  }
  if (typeof raw.attestationDigest !== 'string' || !HEX32.test(raw.attestationDigest)) {
    throw inputError(`${source}: attestationDigest must be a 32-byte hex string`, 1);
  }
  if (typeof raw.epoch !== 'string' || !EPOCH.test(raw.epoch) || BigInt(raw.epoch) > MAX_EPOCH) {
    throw inputError(`${source}: epoch must be a canonical positive decimal uint256 string`, 1);
  }
  if (typeof raw.anchoredTimestamp !== 'number' || !Number.isFinite(raw.anchoredTimestamp) || raw.anchoredTimestamp <= 0) {
    throw inputError(`${source}: anchoredTimestamp must be a positive finite number`, 1);
  }

  const entry = {
    agentId: raw.agentId,
    epoch: BigInt(raw.epoch),
    anchoredTimestamp: raw.anchoredTimestamp,
    attestationDigest: raw.attestationDigest,
  };
  try {
    // Reuse the daemon's record validation instead of keeping a divergent copy.
    new AttestationPrunerDaemon().recordAttestation(entry);
  } catch (error) {
    throw inputError(`${source}: ${error.message}`, 1);
  }
  return { ...raw };
}

function parseArchive(text, filename) {
  const records = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed) {
      const source = `${filename}:${index + 1}`;
      records.push({ record: parseRecord(trimmed, source), source });
    }
  });
  return records;
}

function mergeArchives(archives) {
  const seen = new Map();
  const merged = [];
  let duplicates = 0;

  for (const { records } of archives) {
    for (const { record, source } of records) {
      const key = `${record.agentId.toLowerCase()}:${record.epoch}`;
      const existing = seen.get(key);
      if (existing) {
        const same = existing.anchoredTimestamp === record.anchoredTimestamp &&
          existing.attestationDigest.toLowerCase() === record.attestationDigest.toLowerCase();
        if (same) {
          duplicates++;
          continue;
        }
        throw inputError(
          `${source}: conflicting records for agent ${record.agentId} epoch ${record.epoch}`,
          1
        );
      }
      seen.set(key, record);
      merged.push(record);
    }
  }

  return { merged, duplicates };
}

function run(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.length !== 0 && args.length !== 2) {
    throw inputError(usage, 2);
  }

  let archives;
  if (args.length === 0) {
    // Built-in sample: the second archive repeats the first record and adds a max-uint256 epoch.
    const sampleA = [
      { agentId: '0x' + 'aa'.repeat(32), epoch: '9007199254740993', anchoredTimestamp: 1700000000000, attestationDigest: '0x' + '11'.repeat(32) },
      { agentId: '0x' + 'bb'.repeat(32), epoch: '2', anchoredTimestamp: 1700000001000, attestationDigest: '0x' + '22'.repeat(32) },
    ].map((record) => JSON.stringify(record)).join('\n');
    const sampleB = [
      { agentId: '0x' + 'aa'.repeat(32), epoch: '9007199254740993', anchoredTimestamp: 1700000000000, attestationDigest: '0x' + '11'.repeat(32) },
      { agentId: '0x' + 'aa'.repeat(32), epoch: MAX_EPOCH.toString(), anchoredTimestamp: 1700000002000, attestationDigest: '0x' + '33'.repeat(32) },
    ].map((record) => JSON.stringify(record)).join('\n');
    archives = [
      { filename: '<sample-a>', records: parseArchive(sampleA, '<sample-a>') },
      { filename: '<sample-b>', records: parseArchive(sampleB, '<sample-b>') },
    ];
  } else {
    archives = args.map((filename) => {
      let text;
      try {
        text = readFileSync(filename, 'utf8');
      } catch (error) {
        throw inputError(`Unable to read ${filename}: ${error.message}`, 2);
      }
      return { filename, records: parseArchive(text, filename) };
    });
  }

  const { merged } = mergeArchives(archives);
  for (const record of merged) console.log(JSON.stringify(record));
}

if (require.main === module) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = error.exitCode || 2;
  }
}

module.exports = { mergeArchives, parseArchive, parseRecord };
