#!/usr/bin/env node
const { keccak256, encodeAbiParameters } = require('viem');

// Storage layout of KiteAgentZKAttestation:
// owner (0), pendingOwner (1), verifier (2), attestations (3),
// agentLatestEpoch (4), agentOperator (5).
const MAPPING_SLOTS = Object.freeze({
  attestations: 3,
  agentLatestEpoch: 4,
  agentOperator: 5,
});

const usage = [
  'Usage: node examples/compute-storage-slot.cjs [mapping key | -h | --help]',
  '',
  'Computes the storage slot for a bytes32-keyed public mapping in',
  'KiteAgentZKAttestation: attestations(bytes32), agentLatestEpoch(bytes32),',
  'or agentOperator(bytes32).',
  '',
  'Without arguments, prints sample slots for key 0x11...11.',
  'With two arguments, mapping is one of attestations|agentLatestEpoch|agentOperator',
  'and key is a 0x-prefixed 32-byte hex string.',
].join('\n');

function computeMappingSlot(mapping, key) {
  if (typeof mapping !== 'string' || !Object.prototype.hasOwnProperty.call(MAPPING_SLOTS, mapping)) {
    throw new Error(`Unknown mapping "${mapping}" (expected attestations, agentLatestEpoch, or agentOperator)`);
  }
  if (typeof key !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error('key must be a 0x-prefixed 32-byte hex string');
  }
  const slot = MAPPING_SLOTS[mapping];
  return {
    mapping,
    slot,
    key,
    storageSlot: keccak256(encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'uint256' }],
      [key, BigInt(slot)]
    )),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length === 0) {
  const sampleKey = '0x' + '11'.repeat(32);
  const rows = Object.keys(MAPPING_SLOTS).map((mapping) => computeMappingSlot(mapping, sampleKey));
  console.log(JSON.stringify(rows, null, 2));
} else if (args.length === 2) {
  try {
    console.log(JSON.stringify(computeMappingSlot(args[0], args[1]), null, 2));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.error(usage);
    process.exitCode = 2;
  }
} else {
  console.error(usage);
  process.exitCode = 2;
}
