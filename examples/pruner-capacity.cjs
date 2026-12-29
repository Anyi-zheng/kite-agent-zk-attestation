#!/usr/bin/env node
const usage = 'Usage: node examples/pruner-capacity.cjs [-h | --help]';
const args = process.argv.slice(2);

if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const { AttestationPrunerDaemon } = require('../dist/index.js');
  const agentId = '0x' + '11'.repeat(32);
  const daemon = new AttestationPrunerDaemon(undefined, 2);
  // Timestamps are positive finite numbers in the daemon's local clock domain.
  // The tie at 1000 shows that equal timestamps evict the earliest inserted entry first.
  const entries = [
    { epoch: 1n, anchoredTimestamp: 2000 },
    { epoch: 2n, anchoredTimestamp: 1000 },
    { epoch: 3n, anchoredTimestamp: 1000 },
    { epoch: 4n, anchoredTimestamp: 2000 },
  ];
  const steps = [];
  for (const { epoch, anchoredTimestamp } of entries) {
    daemon.recordAttestation({
      agentId,
      epoch,
      anchoredTimestamp,
      attestationDigest: '0x' + epoch.toString(16).padStart(64, '0'),
    });
    steps.push({
      recordedEpoch: epoch.toString(),
      retainedEpochs: daemon.getRecords().map(entry => entry.epoch.toString()),
    });
  }
  console.log(JSON.stringify({ capacity: 2, steps }, null, 2));
}
