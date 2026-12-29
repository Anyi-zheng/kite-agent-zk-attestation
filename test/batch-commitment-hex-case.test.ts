import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import { computeBatchCommitment, computeProofItemDigest } from '../src/index.js';
import { SnarkRecursionOptimizer } from '../src/optimizer.js';
import type { AgentExecutionProof } from '../src/types.js';

const toUpperHex = (value: Hex): Hex => (`0x${value.slice(2).toUpperCase()}`) as Hex;
const toMixedHex = (value: Hex): Hex =>
  (`0x${value
    .slice(2)
    .split('')
    .map((ch, idx) => (idx % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase()))
    .join('')}`) as Hex;

const BASE_PROOF: AgentExecutionProof = {
  agentId: `0x${'ab'.repeat(32)}` as Hex,
  stateHash: `0x${'cd'.repeat(32)}` as Hex,
  computationEpoch: 9007199254740993n,
  x402ReceiptHash: `0x${'ef'.repeat(32)}` as Hex,
  zkProof: `0x${'9a'.repeat(33)}` as Hex,
};

describe('batch commitment helper hex-case parity', () => {
  const optimizer = new SnarkRecursionOptimizer();

  it('produces identical item digests from computeProofItemDigest across hex casings', () => {
    const lowerDigest = computeProofItemDigest(BASE_PROOF);
    const upperProof: AgentExecutionProof = {
      ...BASE_PROOF,
      agentId: toUpperHex(BASE_PROOF.agentId),
      stateHash: toUpperHex(BASE_PROOF.stateHash),
      x402ReceiptHash: toUpperHex(BASE_PROOF.x402ReceiptHash),
      zkProof: toUpperHex(BASE_PROOF.zkProof),
    };
    const mixedProof: AgentExecutionProof = {
      ...BASE_PROOF,
      agentId: toMixedHex(BASE_PROOF.agentId),
      stateHash: toMixedHex(BASE_PROOF.stateHash),
      x402ReceiptHash: toMixedHex(BASE_PROOF.x402ReceiptHash),
      zkProof: toMixedHex(BASE_PROOF.zkProof),
    };

    expect(computeProofItemDigest(upperProof)).toBe(lowerDigest);
    expect(computeProofItemDigest(mixedProof)).toBe(lowerDigest);
    expect(optimizer.commitProofs([mixedProof]).proofDigests).toEqual([lowerDigest]);
  });

  it('produces identical batch commitments when replaying upper and mixed-case digest lists', () => {
    const secondProof: AgentExecutionProof = {
      ...BASE_PROOF,
      computationEpoch: BASE_PROOF.computationEpoch + 1n,
      zkProof: `0x${'bc'.repeat(32)}` as Hex,
    };
    const digests = [
      computeProofItemDigest(BASE_PROOF),
      computeProofItemDigest(secondProof),
    ];
    const expected = computeBatchCommitment(digests);

    expect(computeBatchCommitment(digests.map(toUpperHex))).toBe(expected);
    expect(computeBatchCommitment([toUpperHex(digests[0]), toMixedHex(digests[1])])).toBe(expected);
    expect(optimizer.commitProofs([BASE_PROOF, secondProof]).commitment).toBe(expected);
  });
});
