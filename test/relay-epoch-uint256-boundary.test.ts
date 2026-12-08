import { describe, it, expect } from 'vitest';
import { type Hex, pad, size, toHex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { AgentExecutionProofSchema, type AgentExecutionProof } from '../src/types.js';

const maxEpoch = 2n ** 256n - 1n;
const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: digest('aa'),
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('uint256 epoch boundary', () => {
  it('accepts the largest uint256 epoch and encodes it into all 32 public-input bytes', async () => {
    const relay = new KiteZKAttestationRelay(undefined, (candidate, publicInputs) => {
      expect(candidate.computationEpoch).toBe(maxEpoch);
      expect(publicInputs[2]).toBe(pad(toHex(maxEpoch), { size: 32 }));
      expect(size(publicInputs[2])).toBe(32);
      return true;
    });

    const accepted = await relay.verifyAttestationProof(proofAt(maxEpoch));
    expect(accepted.valid).toBe(true);
    expect(accepted.epoch).toBe(maxEpoch);
    expect(accepted.attestationDigest).toBe(relay.computeAttestationDigest(proofAt(maxEpoch)));
    expect(relay.lastAcceptedEpoch(proofAt(maxEpoch).agentId)).toBe(maxEpoch);
  });

  it('rejects max + 1 as out of range and max - 1 as a rollback after max', async () => {
    expect(AgentExecutionProofSchema.safeParse(proofAt(maxEpoch + 1n)).success).toBe(false);

    const relay = new KiteZKAttestationRelay(undefined, () => true);
    expect((await relay.verifyAttestationProof(proofAt(maxEpoch))).valid).toBe(true);

    const rollback = await relay.verifyAttestationProof(proofAt(maxEpoch - 1n));
    expect(rollback.valid).toBe(false);
    expect(rollback.rejectionReason).toContain('Epoch rollback or replay');
    expect(relay.lastAcceptedEpoch(proofAt(maxEpoch).agentId)).toBe(maxEpoch);
  });
});
