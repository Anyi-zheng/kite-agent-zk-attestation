const assert = require('node:assert/strict');
const {computeBatchCommitment, computeProofItemDigest} = require('../dist/index.js');

// In an application, load this commitment independently of the receipt.
const trustedCommitment = '0xda25a9481b7c98081d013006173b0670426e6d2a792dcdc8c6749d406ce92a09';
const receipt = {
  index: 1,
  proofDigests: [
    '0x' + '44'.repeat(32),
    '0x7dadd36fe8ca45fa9f9fddb7a01ea1ea1cf18cdb1a1bb792ba8d5bb0f2808c0a',
  ],
  proof: {
    agentId: '0x' + '11'.repeat(32),
    stateHash: '0x' + '22'.repeat(32),
    computationEpoch: '9007199254740993',
    x402ReceiptHash: '0x' + '33'.repeat(32),
    zkProof: '0xabcd',
  },
};

function checkReceipt({proof, index, proofDigests}, commitment) {
  assert(Number.isSafeInteger(index) && index >= 0 && index < proofDigests.length, 'invalid item index');
  assert.equal(computeBatchCommitment(proofDigests), commitment.toLowerCase(), 'batch commitment mismatch');
  assert(typeof proof.computationEpoch === 'string' && /^[1-9][0-9]*$/.test(proof.computationEpoch),
    'store computationEpoch as a positive decimal string in JSON');
  const item = computeProofItemDigest({...proof, computationEpoch: BigInt(proof.computationEpoch)});
  assert.equal(item, proofDigests[index].toLowerCase(), 'item digest mismatch');
}

const args = process.argv.slice(2);
if (args.length === 0) {
  checkReceipt(receipt, trustedCommitment);
  assert.throws(() => checkReceipt({...receipt, index: 0}, trustedCommitment), /item digest mismatch/);
  assert.throws(() => checkReceipt({...receipt, proofDigests: [...receipt.proofDigests].reverse()}, trustedCommitment),
    /batch commitment mismatch/);
  console.log('Receipt matches the trusted batch at index 1.');
} else if (args.length === 2 || (args.length === 4 && args[2] === '--expected-receipt-hash')) {
  try {
    const [file, commitment, , expectedHash] = args;
    assert(/^0x[0-9a-fA-F]{64}$/.test(commitment), 'expected a 32-byte trusted batch commitment');
    if (expectedHash !== undefined) {
      assert(/^0x[0-9a-fA-F]{64}$/.test(expectedHash), 'expected a 32-byte x402 receipt hash');
    }
    const saved = JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
    checkReceipt(saved, commitment);
    if (expectedHash !== undefined) {
      // Avoid printing both payment identifiers in an assertion diff.
      assert(saved.proof.x402ReceiptHash.toLowerCase() === expectedHash.toLowerCase(),
        'x402 receipt hash mismatch');
    }
    console.log(`Receipt matches the trusted batch at index ${saved.index}.`);
  } catch (error) {
    console.error(`Receipt check failed: ${error.message}`);
    process.exitCode = 1;
  }
} else {
  console.error('Usage: node examples/check-batch-receipt.cjs [receipt.json trusted-commitment [--expected-receipt-hash HASH]]');
  process.exitCode = 2;
}
