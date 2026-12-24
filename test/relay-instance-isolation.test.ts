import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof } from '../src/types.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const agent = digest('aa');
const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: agent,
  stateHash: digest('22'),
  computationEpoch,
  x402ReceiptHash: digest('33'),
  zkProof: '0x1234',
});

describe('relay instance isolation', () => {
  it('keeps epoch caches independent across relay instances', async () => {
    const first = new KiteZKAttestationRelay(undefined, () => true);
    const second = new KiteZKAttestationRelay(undefined, () => true);

    expect((await first.verifyAttestationProof(proofAt(5n))).valid).toBe(true);
    expect(second.lastAcceptedEpoch(agent)).toBeNull();

    expect((await second.verifyAttestationProof(proofAt(1n))).valid).toBe(true);
    expect(first.lastAcceptedEpoch(agent)).toBe(5n);
    expect(second.lastAcceptedEpoch(agent)).toBe(1n);
    expect(first.knownAgentCount()).toBe(1);
    expect(second.knownAgentCount()).toBe(1);
  });

  it('does not share forget or clear operations between instances', async () => {
    const first = new KiteZKAttestationRelay(undefined, () => true);
    const second = new KiteZKAttestationRelay(undefined, () => true);
    await first.verifyAttestationProof(proofAt(5n));
    await second.verifyAttestationProof(proofAt(7n));

    expect(first.forgetAgent(agent)).toBe(true);
    expect(first.knownAgentCount()).toBe(0);
    expect(second.knownAgentCount()).toBe(1);
    expect(second.lastAcceptedEpoch(agent)).toBe(7n);

    first.clearKnownEpochs();
    expect(second.lastAcceptedEpoch(agent)).toBe(7n);
    expect((await first.verifyAttestationProof(proofAt(1n))).valid).toBe(true);
    expect(second.lastAcceptedEpoch(agent)).toBe(7n);
  });

  it('does not let one relay rejection affect another relay acceptance', async () => {
    const rejecting = new KiteZKAttestationRelay(undefined, () => false);
    const accepting = new KiteZKAttestationRelay(undefined, () => true);

    expect((await rejecting.verifyAttestationProof(proofAt(5n))).valid).toBe(false);
    expect(rejecting.knownAgentCount()).toBe(0);

    expect((await accepting.verifyAttestationProof(proofAt(5n))).valid).toBe(true);
    expect(accepting.lastAcceptedEpoch(agent)).toBe(5n);
  });
});
