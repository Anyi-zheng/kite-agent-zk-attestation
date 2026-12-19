import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;

function proof(agentId: Hex, computationEpoch = 1n): AgentExecutionProof {
  return {
    agentId,
    stateHash: ('0x' + '11'.repeat(32)) as Hex,
    computationEpoch,
    x402ReceiptHash: ('0x' + '22'.repeat(32)) as Hex,
    zkProof: '0x1234',
  };
}

describe('KiteZKAttestationRelay.getKnownAgents', () => {
  it('starts empty and returns a caller-owned snapshot', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    expect(relay.getKnownAgents()).toEqual([]);

    await relay.verifyAttestationProof(proof(agentA));
    const snapshot = relay.getKnownAgents();
    expect(snapshot).toEqual([agentA]);

    snapshot.push(agentB);
    snapshot.length = 0;
    expect(relay.getKnownAgents()).toEqual([agentA]);
  });

  it('lists lowercase IDs in first-acceptance order and reflects removals', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const upperA = ('0x' + 'AA'.repeat(32)) as Hex;
    await relay.verifyAttestationProof(proof(upperA, 1n));
    await relay.verifyAttestationProof(proof(agentB, 1n));
    // Re-accepting a tracked agent keeps its original position in the list.
    await relay.verifyAttestationProof(proof(agentA, 2n));
    expect(relay.getKnownAgents()).toEqual([agentA, agentB]);

    // The list can drive cache maintenance without tracking IDs separately.
    for (const agentId of relay.getKnownAgents()) {
      expect(relay.lastAcceptedEpoch(agentId)).not.toBeNull();
    }

    expect(relay.forgetAgent(agentB)).toBe(true);
    expect(relay.getKnownAgents()).toEqual([agentA]);
    relay.clearKnownEpochs();
    expect(relay.getKnownAgents()).toEqual([]);
  });
});
