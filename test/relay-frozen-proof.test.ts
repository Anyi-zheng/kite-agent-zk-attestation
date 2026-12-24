import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

const proof: AgentExecutionProof = {
  agentId: digest('aa'),
  stateHash: digest('11'),
  computationEpoch: 7n,
  x402ReceiptHash: digest('22'),
  zkProof: '0x1234',
  timestamp: 1_700_000_000_000,
};

describe('relay frozen proof input', () => {
  it('computes digest and public inputs from a frozen proof without mutation', () => {
    const frozen = Object.freeze({ ...proof });
    const relay = new KiteZKAttestationRelay(undefined, () => true);

    expect(relay.computeAttestationDigest(frozen)).toBe(relay.computeAttestationDigest(proof));
    expect(relay.generateVerifierPublicInputs(frozen)).toEqual(relay.generateVerifierPublicInputs(proof));
    expect(frozen).toEqual(proof);
  });

  it('verifies a frozen proof and passes the original values to the verifier', async () => {
    const frozen = Object.freeze({ ...proof });
    const expectedInputs = new KiteZKAttestationRelay(undefined, () => true)
      .generateVerifierPublicInputs(proof);
    let calls = 0;
    const relay = new KiteZKAttestationRelay(undefined, (candidate, publicInputs) => {
      calls++;
      expect(candidate).toEqual(proof);
      expect(publicInputs).toEqual(expectedInputs);
      return true;
    });

    const result = await relay.verifyAttestationProof(frozen);

    expect(calls).toBe(1);
    expect(result.valid).toBe(true);
    expect(result.attestationDigest).toBe(relay.computeAttestationDigest(proof));
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(proof.computationEpoch);
    expect(frozen).toEqual(proof);
  });
});
