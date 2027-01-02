import { describe, it, expect, vi } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: digest('aa'),
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('epoch rejection skips the verifier', () => {
  it.each([4n, 5n])(
    'does not invoke the verifier for epoch %s after epoch 5 was accepted',
    async rejectedEpoch => {
      const verifier = vi.fn((_proof: ReturnType<typeof proofAt>) => true);
      const relay = new KiteZKAttestationRelay(undefined, verifier);

      expect((await relay.verifyAttestationProof(proofAt(5n))).valid).toBe(true);
      expect(verifier).toHaveBeenCalledTimes(1);
      expect(verifier.mock.calls[0][0].computationEpoch).toBe(5n);

      const rejected = await relay.verifyAttestationProof(proofAt(rejectedEpoch));
      expect(rejected.valid).toBe(false);
      expect(rejected.rejectionReason).toContain('Epoch rollback or replay');
      expect(verifier).toHaveBeenCalledTimes(1);
      expect(relay.lastAcceptedEpoch(proofAt(5n).agentId)).toBe(5n);
    }
  );
});
