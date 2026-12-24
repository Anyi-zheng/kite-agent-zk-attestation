import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof } from '../src/types.js';

const makeProof = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: ('0x' + '11'.repeat(32)) as Hex,
  stateHash: ('0x' + '22'.repeat(32)) as Hex,
  computationEpoch,
  x402ReceiptHash: ('0x' + '33'.repeat(32)) as Hex,
  zkProof: '0x1234',
});

describe('relay verifier public inputs', () => {
  it.each([
    [1n, '0x' + '0'.repeat(63) + '1'],
    [100n, '0x' + '0'.repeat(62) + '64'],
    [0x1234n, '0x' + '0'.repeat(60) + '1234'],
  ])('passes epoch %s left-padded to 32 bytes in slot 2', async (computationEpoch, expectedEpoch) => {
    const proof = makeProof(computationEpoch);
    let receivedInputs: readonly [Hex, Hex, Hex, Hex] | undefined;
    const relay = new KiteZKAttestationRelay(undefined, (_proof, publicInputs) => {
      receivedInputs = publicInputs;
      return true;
    });

    const result = await relay.verifyAttestationProof(proof);

    expect(result.valid).toBe(true);
    expect(receivedInputs).toEqual([
      proof.agentId,
      proof.stateHash,
      expectedEpoch,
      proof.x402ReceiptHash,
    ]);
    expect(receivedInputs?.[2]).toHaveLength(66);
    expect(relay.generateVerifierPublicInputs(proof)[2]).toBe(expectedEpoch);
  });

  it('encodes every public input slot as a 32-byte hex value', () => {
    const inputs = new KiteZKAttestationRelay().generateVerifierPublicInputs(makeProof(0x1234n));
    expect(inputs).toHaveLength(4);
    for (const slot of inputs) {
      expect(slot).toMatch(/^0x[0-9a-fA-F]{64}$/);
    }
  });
});
