import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

const agentA = ('0x' + 'aa'.repeat(32)) as Hex;
const agentB = ('0x' + 'bb'.repeat(32)) as Hex;
const agentC = ('0x' + 'cc'.repeat(32)) as Hex;

function proof(agentId: Hex, computationEpoch = 1n): AgentExecutionProof {
  return {
    agentId,
    stateHash: ('0x' + '11'.repeat(32)) as Hex,
    computationEpoch,
    x402ReceiptHash: ('0x' + '22'.repeat(32)) as Hex,
    zkProof: '0x1234',
  };
}

function gate() {
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>(resolve => { enter = resolve; });
  const pending = new Promise<void>(resolve => { release = resolve; });
  return {
    entered,
    release: () => release(),
    wait: async () => { enter(); await pending; },
  };
}

describe('KiteZKAttestationRelay.getKnownAgents acceptance order', () => {
  it('lists agents by acceptance completion rather than submission order', async () => {
    const a = gate();
    const b = gate();
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async candidate => {
      if (candidate.agentId.toLowerCase() === agentA) await a.wait();
      if (candidate.agentId.toLowerCase() === agentB) await b.wait();
      return true;
    });

    const upperA = ('0x' + 'AA'.repeat(32)) as Hex;
    const first = relay.verifyAttestationProof(proof(upperA, 1n));
    const second = relay.verifyAttestationProof(proof(agentB, 1n));
    await Promise.all([a.entered, b.entered]);
    expect(relay.getKnownAgents()).toEqual([]);

    b.release();
    expect((await second).valid).toBe(true);
    expect(relay.getKnownAgents()).toEqual([agentB]);

    a.release();
    expect((await first).valid).toBe(true);
    expect(relay.getKnownAgents()).toEqual([agentB, agentA]);
  });

  it('keeps rejected agents out and moves re-accepted agents to the end', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, candidate =>
      candidate.agentId.toLowerCase() !== agentC);

    await relay.verifyAttestationProof(proof(agentA, 1n));
    await relay.verifyAttestationProof(proof(agentB, 1n));
    const rejected = await relay.verifyAttestationProof(proof(agentC, 1n));
    expect(rejected.valid).toBe(false);
    expect(relay.getKnownAgents()).toEqual([agentA, agentB]);

    expect(relay.forgetAgent(agentA)).toBe(true);
    expect(relay.getKnownAgents()).toEqual([agentB]);

    await relay.verifyAttestationProof(proof(agentA, 1n));
    expect(relay.getKnownAgents()).toEqual([agentB, agentA]);
  });
});
