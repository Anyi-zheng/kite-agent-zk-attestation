import { describe, it, expect } from 'vitest';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { AgentExecutionProof, KITE_TESTNET_CONFIG } from '../src/types.js';

const baseProof: AgentExecutionProof = {
  agentId: '0x' + '11'.repeat(32),
  stateHash: '0x' + '22'.repeat(32),
  computationEpoch: 5n,
  x402ReceiptHash: '0x' + '33'.repeat(32),
  zkProof: '0xdeadbeef',
};

describe('KiteZKAttestationRelay epoch cache after rejected proofs', () => {
  it('does not track an agent when verification fails or throws', async () => {
    const refusing = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => false);
    const refused = await refusing.verifyAttestationProof(baseProof);
    expect(refused.valid).toBe(false);
    expect(refused.rejectionReason).toBe('Proof verification failed');
    expect(refusing.knownAgentCount()).toBe(0);
    expect(refusing.lastAcceptedEpoch(baseProof.agentId)).toBeNull();

    const failing = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      throw new Error('offline');
    });
    const unavailable = await failing.verifyAttestationProof(baseProof);
    expect(unavailable.valid).toBe(false);
    expect(unavailable.rejectionReason).toBe('Proof verifier unavailable');
    expect(failing.knownAgentCount()).toBe(0);
    expect(failing.lastAcceptedEpoch(baseProof.agentId)).toBeNull();
  });

  it('does not track an agent for schema-invalid proofs', async () => {
    let calls = 0;
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => {
      calls++;
      return true;
    });
    const invalid = { ...baseProof, stateHash: '0x1234' } as unknown as AgentExecutionProof;
    const result = await relay.verifyAttestationProof(invalid);
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toContain('Schema validation failed');
    expect(calls).toBe(0);
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(baseProof.agentId)).toBeNull();
  });

  it('keeps the previously accepted epoch when a higher epoch is later rejected', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => proof.computationEpoch === 5n);
    expect((await relay.verifyAttestationProof(baseProof)).valid).toBe(true);
    expect(relay.lastAcceptedEpoch(baseProof.agentId)).toBe(5n);

    const rejected = await relay.verifyAttestationProof({ ...baseProof, computationEpoch: 6n });
    expect(rejected.valid).toBe(false);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(baseProof.agentId)).toBe(5n);
  });
});
