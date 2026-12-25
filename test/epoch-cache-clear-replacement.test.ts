import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'A'.repeat(64)) as Hex;
const agentB = ('0x' + 'b'.repeat(64)) as Hex;

const proof = (agentId: Hex, computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  computationEpoch,
  stateHash: ('0x' + '2'.repeat(64)) as Hex,
  x402ReceiptHash: ('0x' + '3'.repeat(64)) as Hex,
  zkProof: '0xdeadbeef',
});

function gate() {
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const pending = new Promise<void>(resolve => { release = resolve; });
  return { entered, release: () => release(), wait: async () => { enter(); await pending; } };
}

describe('clearKnownEpochs replacement work', () => {
  it('rejects the pre-clear pending proof and accepts a fresh sequence', async () => {
    const old = gate();
    const fresh = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
      if (candidate.computationEpoch === 20n) await old.wait();
      if (candidate.computationEpoch === 1n) await fresh.wait();
      return true;
    });
    const previous = relay.verifyAttestationProof(proof(agentA, 20n));
    await old.entered;
    relay.clearKnownEpochs();
    const next = relay.verifyAttestationProof(proof(agentA, 1n));
    await fresh.entered;
    old.release();
    const late = await previous;
    fresh.release();
    const replacement = await next;

    expect(late.valid).toBe(false);
    expect(late.rejectionReason).toBe('Epoch cache reset during proof verification');
    expect(replacement.valid).toBe(true);
    expect(relay.lastAcceptedEpoch(agentA)).toBe(1n);
    expect(relay.getKnownAgents()).toEqual([agentA.toLowerCase() as Hex]);
    expect(relay.lastAcceptedEpoch(agentB)).toBeNull();
  });
});
