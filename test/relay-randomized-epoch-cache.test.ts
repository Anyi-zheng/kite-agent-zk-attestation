import { describe, expect, it } from 'vitest';
import { zeroHash, type Hex } from 'viem';
import { KiteZKAttestationRelay } from '../src/attestation.js';
import { KITE_TESTNET_CONFIG, type AgentExecutionProof } from '../src/types.js';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function randomInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

type VerifierMode = 'accept' | 'reject' | 'throw';

function verifierModeFromProof(proof: AgentExecutionProof): VerifierMode {
  const last = proof.zkProof.slice(-2).toLowerCase();
  if (last === 'f0') return 'reject';
  if (last === 'f1') return 'throw';
  return 'accept';
}

function makeProof(
  rng: () => number,
  agentId: Hex,
  index: number
): AgentExecutionProof {
  const mode = (['accept', 'accept', 'reject', 'throw'] as const)[randomInt(rng, 4)];
  const suffix = mode === 'reject' ? 'f0' : mode === 'throw' ? 'f1' : '01';
  return {
    agentId,
    stateHash: ('0x' + (index + 1).toString(16).padStart(64, '0')) as Hex,
    computationEpoch: BigInt(1 + randomInt(rng, 9)),
    x402ReceiptHash: ('0x' + 'ef'.repeat(32)) as Hex,
    zkProof: ('0x' + 'ab'.repeat(2) + suffix) as Hex,
  };
}

describe('KiteZKAttestationRelay randomized epoch cache behavior', () => {
  it('matches the sequential reference model across verification, forget, and clear operations', async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed);
      const agentIds = [
        ('0x' + '11'.repeat(32)) as Hex,
        ('0x' + '22'.repeat(32)) as Hex,
        ('0x' + 'AA'.repeat(32)) as Hex,
      ];
      const tracked = new Map<string, bigint>();
      let proofIndex = 0;
      const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => {
        const mode = verifierModeFromProof(proof);
        if (mode === 'throw') throw new Error('verifier offline');
        return mode === 'accept';
      });

      for (let step = 0; step < 60; step++) {
        const agentId = agentIds[randomInt(rng, agentIds.length)];
        const key = agentId.toLowerCase();
        const action = randomInt(rng, 10);

        if (action < 2) {
          expect(relay.forgetAgent(agentId)).toBe(tracked.delete(key));
        } else if (action === 2) {
          relay.clearKnownEpochs();
          tracked.clear();
        } else {
          const proof = makeProof(rng, agentId, proofIndex++);
          const digest = relay.computeAttestationDigest(proof);
          const lastEpoch = tracked.get(key) ?? 0n;
          const result = await relay.verifyAttestationProof(proof);

          if (proof.computationEpoch <= lastEpoch) {
            expect(result).toEqual({
              valid: false,
              attestationDigest: digest,
              epoch: proof.computationEpoch,
              agentId: proof.agentId,
              rejectionReason: `Epoch rollback or replay detected: current epoch ${proof.computationEpoch} <= registered ${lastEpoch}`,
            });
          } else {
            const mode = verifierModeFromProof(proof);
            if (mode === 'accept') {
              tracked.set(key, proof.computationEpoch);
              expect(result).toEqual({
                valid: true,
                attestationDigest: digest,
                epoch: proof.computationEpoch,
                agentId: proof.agentId,
              });
            } else if (mode === 'reject') {
              expect(result).toEqual({
                valid: false,
                attestationDigest: digest,
                epoch: proof.computationEpoch,
                agentId: proof.agentId,
                rejectionReason: 'Proof verification failed',
              });
            } else {
              expect(result).toEqual({
                valid: false,
                attestationDigest: digest,
                epoch: proof.computationEpoch,
                agentId: proof.agentId,
                rejectionReason: 'Proof verifier unavailable',
              });
            }
          }
        }

        expect(relay.knownAgentCount()).toBe(tracked.size);
        for (const candidate of agentIds) {
          const candidateKey = candidate.toLowerCase();
          expect(relay.lastAcceptedEpoch(candidate)).toBe(tracked.get(candidateKey) ?? null);
        }
      }
    }
  });

  it('keeps rejected schema inputs out of the cache without changing known agents', async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const valid = {
      agentId: ('0x' + '33'.repeat(32)) as Hex,
      stateHash: ('0x' + '44'.repeat(32)) as Hex,
      computationEpoch: 3n,
      x402ReceiptHash: ('0x' + '55'.repeat(32)) as Hex,
      zkProof: '0xabcd' as Hex,
    };
    expect((await relay.verifyAttestationProof(valid)).valid).toBe(true);

    const invalid = { ...valid, stateHash: '0x1234' as Hex, computationEpoch: 9n };
    const result = await relay.verifyAttestationProof(invalid);
    expect(result.valid).toBe(false);
    expect(result.rejectionReason).toContain('Schema validation failed');
    expect(result.agentId).toBe(zeroHash);
    expect(result.epoch).toBe(0n);
    expect(relay.knownAgentCount()).toBe(1);
    expect(relay.lastAcceptedEpoch(valid.agentId)).toBe(3n);
  });
});
