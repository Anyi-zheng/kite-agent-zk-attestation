import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;

function proofFor(agentId: Hex, computationEpoch = 1n): AgentExecutionProof {
  return {
    agentId,
    stateHash: ('0x' + '11'.repeat(32)) as Hex,
    computationEpoch,
    x402ReceiptHash: ('0x' + '22'.repeat(32)) as Hex,
    zkProof: '0x1234',
  };
}

describe('KiteZKAttestationRelay pending verification cache visibility', () => {
  it('keeps pending and rejected proofs out of the epoch cache until acceptance', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const relay = new KiteZKAttestationRelay(undefined, async candidate => {
      if (candidate.agentId.toLowerCase() === agentA) await gate;
      return candidate.agentId.toLowerCase() === agentA;
    });

    const pending = relay.verifyAttestationProof(proofFor(agentA));
    expect(relay.knownAgentCount()).toBe(0);
    expect(relay.lastAcceptedEpoch(agentA)).toBeNull();

    release();
    const accepted = await pending;
    expect(accepted.valid).toBe(true);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);

    const rejected = await relay.verifyAttestationProof(proofFor(agentB));
    expect(rejected.valid).toBe(false);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentB)).toBeNull();
  });
});
