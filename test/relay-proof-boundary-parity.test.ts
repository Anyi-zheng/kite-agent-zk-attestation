import { describe, it, expect } from 'vitest';
import { type Hex, zeroHash } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const validProof: AgentExecutionProof = {
  agentId: ('0x' + '11'.repeat(32)) as Hex,
  stateHash: ('0x' + '22'.repeat(32)) as Hex,
  computationEpoch: 7n,
  x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
  zkProof: '0x1234',
};

function errorMessage(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected the relay helper to reject the proof');
}

describe('relay proof boundary validation parity', () => {
  it.each([
    ['a string computation epoch', { ...validProof, computationEpoch: '7' }],
    ['a missing state hash', { ...validProof, stateHash: undefined }],
    ['an odd-length proof payload', { ...validProof, zkProof: '0x123' }],
    ['a non-object payload', null],
  ])('rejects %s before digesting, encoding or verifying', async (_label, raw) => {
    let verifierCalls = 0;
    const relay = new KiteZKAttestationRelay(undefined, () => {
      verifierCalls++;
      return true;
    });

    const digestError = errorMessage(() => relay.computeAttestationDigest(raw as never));
    const inputsError = errorMessage(() => relay.generateVerifierPublicInputs(raw as never));

    expect(digestError).toBe(inputsError);
    expect(digestError).toMatch(/^Invalid attestation proof: /);

    const result = await relay.verifyAttestationProof(raw);
    expect(result).toMatchObject({
      valid: false,
      attestationDigest: zeroHash,
      epoch: 0n,
      agentId: zeroHash,
    });
    expect(result.rejectionReason).toMatch(/^Schema validation failed: /);
    expect(verifierCalls).toBe(0);
  });
});
