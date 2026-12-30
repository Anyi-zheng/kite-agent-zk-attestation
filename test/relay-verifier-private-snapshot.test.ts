import { describe, expect, it, vi } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const validProof: AgentExecutionProof = {
  agentId: '0x1111111111111111111111111111111111111111111111111111111111111111',
  stateHash: '0x2222222222222222222222222222222222222222222222222222222222222222',
  computationEpoch: 100n,
  x402ReceiptHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
  zkProof: '0xdeadbeef1234567890abcdef',
};

describe('KiteZKAttestationRelay locked constructor verifier', () => {
  it('ignores a verifier overwritten on the instance after construction', async () => {
    const original = vi.fn(() => false);
    const replacement = vi.fn(() => true);
    const relay = new KiteZKAttestationRelay(undefined, original);

    expect(Reflect.set(relay, 'verifyProof', replacement)).toBe(false);
    const result = await relay.verifyAttestationProof(validProof);

    expect(original).toHaveBeenCalledTimes(1);
    expect(replacement).not.toHaveBeenCalled();
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toBe('Proof verification failed');
  });

  it('ignores deleting the verifier property on the instance after construction', async () => {
    const original = vi.fn(() => true);
    const relay = new KiteZKAttestationRelay(undefined, original);

    expect(Reflect.deleteProperty(relay, 'verifyProof')).toBe(false);
    const result = await relay.verifyAttestationProof(validProof);

    expect(original).toHaveBeenCalledTimes(1);
    expect(result.valid).toBe(true);
  });
});
