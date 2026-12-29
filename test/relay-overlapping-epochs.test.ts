import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { type AgentExecutionProof, KITE_TESTNET_CONFIG } from '../src/types.js';

const agentId = `0x${'aa'.repeat(32)}` as Hex;

function proofFor(computationEpoch: bigint, stateHashByte: string): AgentExecutionProof {
  return {
    agentId,
    stateHash: `0x${stateHashByte.repeat(32)}`,
    computationEpoch,
    x402ReceiptHash: `0x${'22'.repeat(32)}`,
    zkProof: '0x1234',
  };
}

describe('KiteZKAttestationRelay overlapping same-agent epochs', () => {
  it('accepts a lower pending epoch completed first, then advances to the higher pending epoch', async () => {
    const releases = new Map<bigint, () => void>();
    const blockers = new Map<bigint, Promise<void>>();
    for (const epoch of [5n, 6n]) {
      let release!: () => void;
      blockers.set(epoch, new Promise<void>((resolve) => { release = resolve; }));
      releases.set(epoch, release);
    }
    const completed: bigint[] = [];
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, async (candidate) => {
      await blockers.get(candidate.computationEpoch);
      completed.push(candidate.computationEpoch);
      return true;
    });

    const lowerProof = proofFor(5n, '11');
    const higherProof = proofFor(6n, '33');
    const lower = relay.verifyAttestationProof(lowerProof);
    const higher = relay.verifyAttestationProof(higherProof);

    releases.get(5n)!();
    const lowerResult = await lower;
    expect(lowerResult).toMatchObject({
      valid: true,
      agentId,
      epoch: 5n,
      attestationDigest: relay.computeAttestationDigest(lowerProof),
    });
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentId)).toBe(5n);

    releases.get(6n)!();
    const higherResult = await higher;
    expect(higherResult).toMatchObject({
      valid: true,
      agentId,
      epoch: 6n,
      attestationDigest: relay.computeAttestationDigest(higherProof),
    });
    expect(completed).toEqual([5n, 6n]);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(agentId)).toBe(6n);
  });
});
