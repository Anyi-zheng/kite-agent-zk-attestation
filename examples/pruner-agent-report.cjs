#!/usr/bin/env node
const usage = [
  'Usage: node examples/pruner-agent-report.cjs [agent-id | -h | --help]',
  '',
  'Without an argument, lists every archived record and the distinct tracked agents.',
  'With a 32-byte agent id (0x + 64 hex chars), lists that agent\'s records case-insensitively.',
  'Epochs are exported as decimal strings so uint256 values survive JSON serialization.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 1 && !/^0x[0-9a-fA-F]{64}$/.test(args[0])) {
  console.error('Invalid agent id: expected a 32-byte hex string (0x + 64 hex chars)');
  process.exitCode = 2;
} else {
  const { AttestationPrunerDaemon } = require('../dist/index.js');
  const archive = new AttestationPrunerDaemon();
  const agentA = '0x' + 'AA'.repeat(32);
  const agentB = '0x' + 'bb'.repeat(32);
  const entries = [
    { agentId: agentA, epoch: 9007199254740992n, anchoredTimestamp: 1_700_000_000_000, attestationDigest: '0x' + 'aa'.repeat(32) },
    { agentId: agentB, epoch: 1n, anchoredTimestamp: 1_700_000_001_000, attestationDigest: '0x' + 'bb'.repeat(32) },
    { agentId: agentA.toLowerCase(), epoch: 9007199254740993n, anchoredTimestamp: 1_700_000_002_000, attestationDigest: '0x' + 'cc'.repeat(32) },
  ];
  for (const entry of entries) archive.recordAttestation(entry);

  const requestedAgent = args[0];
  const allRecords = archive.getRecords();
  const report = requestedAgent === undefined
    ? {
        recordCount: archive.getRecordCount(),
        trackedAgents: [...new Set(allRecords.map((entry) => entry.agentId.toLowerCase()))].sort(),
        records: allRecords,
      }
    : {
        agentId: requestedAgent,
        records: archive.getRecordsByAgent(requestedAgent),
      };

  console.log(JSON.stringify(report, (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
}
