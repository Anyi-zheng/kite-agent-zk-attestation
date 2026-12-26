import { describe, expect, it } from 'vitest';
import { encodePacked, keccak256, type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const MAX_UINT256 = 2n ** 256n - 1n;

const proof: AgentExecutionProof = {
  agentId: digest('11'),
  stateHash: digest('22'),
  computationEpoch: 42n,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
};

describe('attestation digest max uint256 epoch', () => {
  it('packs the uint256 maximum epoch into the full 32-byte slot', () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const atMax = { ...proof, computationEpoch: MAX_UINT256 };
    const expected = keccak256(
      encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [atMax.agentId, atMax.stateHash, atMax.computationEpoch, atMax.x402ReceiptHash]
      )
    );

    expect(relay.computeAttestationDigest(atMax)).toBe(expected);
    expect(expected).not.toBe(relay.computeAttestationDigest(proof));
  });

  it('returns the same max-epoch digest after verification', async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const atMax = { ...proof, computationEpoch: MAX_UINT256 };
    const accepted = await relay.verifyAttestationProof(atMax);

    expect(accepted.valid).toBe(true);
    expect(accepted.attestationDigest).toBe(relay.computeAttestationDigest(atMax));
    expect(relay.lastAcceptedEpoch(proof.agentId)).toBe(MAX_UINT256);
  });
});
