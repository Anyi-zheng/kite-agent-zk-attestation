import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { AgentExecutionProofSchema, type AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const baseProof: AgentExecutionProof = {
  agentId: digest('aa'),
  stateHash: digest('22'),
  computationEpoch: 5n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};

describe('relay timestamp metadata', () => {
  it.each([1, 1_700_000_000_000, Number.MAX_SAFE_INTEGER])(
    'excludes timestamp %d from the digest and public inputs',
    timestamp => {
      const relay = new KiteZKAttestationRelay(undefined, () => true);
      const stamped = { ...baseProof, timestamp };
      expect(relay.computeAttestationDigest(stamped)).toBe(relay.computeAttestationDigest(baseProof));
      expect(relay.generateVerifierPublicInputs(stamped)).toEqual(relay.generateVerifierPublicInputs(baseProof));
    }
  );

  it.each([0, -1, 1.5, Number.NaN, '1'])(
    'still rejects an invalid timestamp %s at the schema boundary',
    timestamp => {
      const relay = new KiteZKAttestationRelay(undefined, () => true);
      expect(AgentExecutionProofSchema.safeParse({ ...baseProof, timestamp }).success).toBe(false);
      expect(() => relay.computeAttestationDigest({ ...baseProof, timestamp } as unknown as AgentExecutionProof))
        .toThrow('Invalid attestation proof');
    }
  );

  it('verifies a proof carrying a valid timestamp', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const accepted = await relay.verifyAttestationProof({ ...baseProof, timestamp: Date.now() });
    expect(accepted.valid).toBe(true);
    expect(accepted.epoch).toBe(5n);
    expect(accepted.attestationDigest).toBe(relay.computeAttestationDigest(baseProof));
    expect(relay.lastAcceptedEpoch(baseProof.agentId)).toBe(5n);
  });

  it('rejects an invalid timestamp without tracking the agent', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const rejected = await relay.verifyAttestationProof({ ...baseProof, timestamp: 0 } as unknown as AgentExecutionProof);
    expect(rejected.valid).toBe(false);
    expect(rejected.rejectionReason).toMatch(/^Schema validation failed/);
    expect(relay.knownAgentCount()).toBe(0);
  });
});
