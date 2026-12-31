#!/usr/bin/env node
const assert = require('node:assert/strict');

const usage = [
  'Usage: node examples/proof-timestamp-metadata.cjs [-h | --help]',
  '',
  'Demonstrates that the optional proof timestamp is local metadata: it does',
  'not change the attestation digest, verifier public inputs, byte metrics or',
  'ordered batch commitment. Changing zkProof or computationEpoch does.',
].join('\n');

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 0) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const {
    KiteZKAttestationRelay,
    SnarkRecursionOptimizer,
    KITE_TESTNET_CONFIG,
    AgentExecutionProofSchema,
  } = require('../dist/index.js');

  const base = {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: 7n,
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  };
  const stamped = { ...base, timestamp: Date.now() };
  const later = { ...base, timestamp: Date.now() + 60_000 };

  assert.equal(AgentExecutionProofSchema.safeParse(base).success, true);
  assert.equal(AgentExecutionProofSchema.safeParse(stamped).success, true);
  assert.equal(AgentExecutionProofSchema.safeParse(later).success, true);

  const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG);
  assert.equal(relay.computeAttestationDigest(base), relay.computeAttestationDigest(stamped));
  assert.equal(relay.computeAttestationDigest(stamped), relay.computeAttestationDigest(later));
  assert.deepEqual(relay.generateVerifierPublicInputs(base), relay.generateVerifierPublicInputs(stamped));
  assert.deepEqual(relay.generateVerifierPublicInputs(stamped), relay.generateVerifierPublicInputs(later));

  const optimizer = new SnarkRecursionOptimizer();
  const first = optimizer.commitProofs([base]);
  const second = optimizer.commitProofs([stamped]);
  const third = optimizer.commitProofs([later]);
  assert.equal(first.commitment, second.commitment);
  assert.equal(second.commitment, third.commitment);
  assert.deepEqual(first.proofDigests, second.proofDigests);
  assert.deepEqual(optimizer.evaluateCompression([base]), optimizer.evaluateCompression([stamped]));

  const changedProof = optimizer.commitProofs([{ ...base, zkProof: '0xabce' }]);
  assert.notEqual(changedProof.commitment, first.commitment);
  const changedEpoch = optimizer.commitProofs([{ ...base, computationEpoch: 8n }]);
  assert.notEqual(changedEpoch.commitment, first.commitment);

  console.log(`Attestation digest: ${relay.computeAttestationDigest(stamped)}`);
  console.log(`Batch commitment:   ${first.commitment}`);
  console.log('Timestamps differ but digest, public inputs and commitment stay unchanged');
  console.log('Changing zkProof or computationEpoch changes the batch commitment');
}
