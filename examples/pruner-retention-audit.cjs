const { readFileSync } = require('node:fs');

const usage = 'Usage: node examples/pruner-retention-audit.cjs [archive.jsonl] [filter.json]';
const allowedFilterFields = new Set(['maxAgeMs', 'retentionEpochThreshold', 'targetAgentIds']);
const DEFAULT_MAX_AGE_MS = 86_400_000;

function positiveDecimalBigInt(value, field) {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`${field} must be a positive decimal string`);
  }
  return BigInt(value);
}

function nonNegativeDecimalBigInt(value, field) {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${field} must be a non-negative decimal string`);
  }
  return BigInt(value);
}

function parseArchive(text, source) {
  const entries = [];
  const lines = text.split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex].trim();
    if (!line) continue;
    let raw;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new Error(`${source}:${lineIndex + 1}: archive line is not valid JSON`);
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error(`${source}:${lineIndex + 1}: archive line must be a JSON object`);
    }
    if (typeof raw.agentId !== 'string') {
      throw new Error(`${source}:${lineIndex + 1}: agentId must be a string`);
    }
    if (typeof raw.attestationDigest !== 'string') {
      throw new Error(`${source}:${lineIndex + 1}: attestationDigest must be a string`);
    }
    if (typeof raw.anchoredTimestamp !== 'number') {
      throw new Error(`${source}:${lineIndex + 1}: anchoredTimestamp must be a number`);
    }
    entries.push({
      agentId: raw.agentId,
      epoch: positiveDecimalBigInt(raw.epoch, `${source}:${lineIndex + 1}: epoch`),
      anchoredTimestamp: raw.anchoredTimestamp,
      attestationDigest: raw.attestationDigest,
    });
  }
  return entries;
}

function parseFilter(text, source) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`${source}: filter file is not valid JSON`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${source}: filter must be a JSON object`);
  }
  for (const key of Object.keys(raw)) {
    if (!allowedFilterFields.has(key)) {
      throw new Error(`${source}: unknown filter field "${key}"`);
    }
  }
  const filter = {};
  if ('maxAgeMs' in raw) {
    if (typeof raw.maxAgeMs !== 'number') {
      throw new Error(`${source}: maxAgeMs must be a number`);
    }
    filter.maxAgeMs = raw.maxAgeMs;
  }
  if ('retentionEpochThreshold' in raw) {
    filter.retentionEpochThreshold = nonNegativeDecimalBigInt(
      raw.retentionEpochThreshold,
      `${source}: retentionEpochThreshold`
    );
  }
  if ('targetAgentIds' in raw) {
    if (!Array.isArray(raw.targetAgentIds) || raw.targetAgentIds.some((id) => typeof id !== 'string')) {
      throw new Error(`${source}: targetAgentIds must be an array of strings`);
    }
    filter.targetAgentIds = [...raw.targetAgentIds];
  }
  return filter;
}

function sampleArchive() {
  const now = Date.now();
  const day = 86_400_000;
  const agentA = '0x' + 'aa'.repeat(32);
  const agentB = '0x' + 'bb'.repeat(32);
  const digest = (epoch) => '0x' + epoch.toString(16).padStart(64, '0');
  const entries = [
    { agentId: agentA, epoch: 5n, anchoredTimestamp: now - 2 * day, attestationDigest: digest(5n) },
    { agentId: agentA, epoch: 50n, anchoredTimestamp: now - 3_600_000, attestationDigest: digest(50n) },
    { agentId: agentA, epoch: 150n, anchoredTimestamp: now - 2 * day - 1000, attestationDigest: digest(150n) },
    { agentId: agentB, epoch: 1n, anchoredTimestamp: now - 2 * day, attestationDigest: digest(1n) },
    { agentId: agentA, epoch: 200n, anchoredTimestamp: now - 3_600_000, attestationDigest: digest(200n) },
  ];
  return {
    entries,
    filter: { maxAgeMs: day, retentionEpochThreshold: 100n, targetAgentIds: [agentA] },
  };
}

function reportKey(agentId, epoch) {
  return `${agentId.toLowerCase()}:${epoch}`;
}

function prunedKeys(report) {
  return new Set(report.prunedEpochs.map((item) => reportKey(item.agentId, item.epoch)));
}

function auditArchive(daemon, filter) {
  const records = daemon.getRecords();
  const overall = daemon.previewPrune(filter);
  const overallKeys = prunedKeys(overall);

  const filterWithoutEpoch = {
    maxAgeMs: filter.maxAgeMs,
    targetAgentIds: filter.targetAgentIds,
  };
  const ageKeys = filter.retentionEpochThreshold === undefined
    ? overallKeys
    : prunedKeys(daemon.previewPrune(filterWithoutEpoch));

  const epochKeys = filter.retentionEpochThreshold === undefined
    ? new Set()
    : prunedKeys(daemon.previewPrune({
      maxAgeMs: Number.MAX_SAFE_INTEGER,
      retentionEpochThreshold: filter.retentionEpochThreshold,
      targetAgentIds: filter.targetAgentIds,
    }));

  const targetAgents = filter.targetAgentIds
    ? new Set(filter.targetAgentIds.map((id) => id.toLowerCase()))
    : undefined;

  let prunedByAge = 0;
  let prunedByEpoch = 0;
  const auditedEntries = records.map((entry, index) => {
    const key = reportKey(entry.agentId, entry.epoch);
    if (!overallKeys.has(key)) {
      const decision = 'retained';
      const reason = targetAgents && !targetAgents.has(entry.agentId.toLowerCase())
        ? 'not-targeted'
        : 'retained';
      return { index, agentId: entry.agentId, epoch: entry.epoch.toString(), anchoredTimestamp: entry.anchoredTimestamp, decision, reason };
    }
    const byAge = ageKeys.has(key);
    const byEpoch = epochKeys.has(key);
    if (byAge) prunedByAge++;
    if (byEpoch) prunedByEpoch++;
    const reason = byAge && byEpoch ? 'age+epoch' : byAge ? 'age' : 'epoch';
    return { index, agentId: entry.agentId, epoch: entry.epoch.toString(), anchoredTimestamp: entry.anchoredTimestamp, decision: 'pruned', reason };
  });

  return {
    filter: {
      maxAgeMs: filter.maxAgeMs === undefined ? DEFAULT_MAX_AGE_MS : filter.maxAgeMs,
      retentionEpochThreshold: filter.retentionEpochThreshold === undefined
        ? null
        : filter.retentionEpochThreshold.toString(),
      targetAgentIds: filter.targetAgentIds ? [...filter.targetAgentIds] : null,
    },
    summary: {
      scannedCount: overall.scannedCount,
      prunedCount: overall.prunedCount,
      retainedCount: overall.retainedCount,
      prunedByAge,
      prunedByEpoch,
    },
    entries: auditedEntries,
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 2 || args.some((arg) => arg === '' || arg.startsWith('-'))) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const { AttestationPrunerDaemon } = require('../dist/index.js');
    const sample = sampleArchive();
    let entries = sample.entries;
    let filter = sample.filter;
    if (args.length >= 1) entries = parseArchive(readFileSync(args[0], 'utf8'), args[0]);
    if (args.length === 2) filter = parseFilter(readFileSync(args[1], 'utf8'), args[1]);
    const daemon = new AttestationPrunerDaemon();
    for (let index = 0; index < entries.length; index++) {
      try {
        daemon.recordAttestation(entries[index]);
      } catch (err) {
        throw new Error(`archive entry ${index + 1}: ${err.message}`);
      }
    }
    const report = auditArchive(daemon, filter);
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error(`Error: ${err && err.message ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
