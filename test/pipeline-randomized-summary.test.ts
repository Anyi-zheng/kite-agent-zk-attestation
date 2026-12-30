import { describe, expect, it } from 'vitest';
import { encodePacked, keccak256, zeroHash, type Hex } from 'viem';
import { BatchAttestationPipeline } from '../src/pipeline.js';
import type { KiteZKAttestationRelay } from '../src/attestation.js';
import type { AgentExecutionProof, AttestationVerificationResult } from '../src/types.js';

type RelayCall = { proof: AgentExecutionProof; result: AttestationVerificationResult };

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

function proofDigest(proof: AgentExecutionProof): Hex {
  return keccak256(encodePacked(
    ['bytes32', 'bytes32', 'uint256', 'bytes32', 'bytes'],
    [proof.agentId, proof.stateHash, proof.computationEpoch, proof.x402ReceiptHash, proof.zkProof]
  ));
}

function shouldVerify(proof: AgentExecutionProof): boolean {
  return proof.computationEpoch % 3n !== 0n;
}

function makeProof(
  rng: () => number,
  agents: readonly Hex[],
  index: number
): AgentExecutionProof {
  const agentId = agents[randomInt(rng, agents.length)];
  const epoch = BigInt(1 + randomInt(rng, 7));
  const stateHash = ('0x' + (index + 1).toString(16).padStart(64, '0')) as Hex;
  return {
    agentId,
    stateHash,
    computationEpoch: epoch,
    x402ReceiptHash: ('0x' + 'CD'.repeat(32)) as Hex,
    zkProof: ('0x' + 'ab'.repeat(1 + (index % 8))) as Hex,
  };
}

function expectedFromReference(
  proofs: readonly AgentExecutionProof[],
  strictEpochOrdering: boolean,
  stopOnFirstRejection: boolean
): { summary: Record<string, unknown>; relayCalls: number } {
  const seenEpochs = new Map<string, bigint>();
  const acceptedEpochs = new Map<string, bigint>();
  const anchoredDigests: Hex[] = [];
  const rejections: Array<{ agentId: Hex; epoch: bigint; reason: string }> = [];
  let totalProcessed = 0;
  let relayCalls = 0;

  for (const proof of proofs) {
    totalProcessed++;
    const key = proof.agentId.toLowerCase();

    if (strictEpochOrdering) {
      const lastSeen = seenEpochs.get(key);
      if (lastSeen !== undefined && proof.computationEpoch <= lastSeen) {
        rejections.push({
          agentId: proof.agentId,
          epoch: proof.computationEpoch,
          reason: `Strict ordering violation: epoch ${proof.computationEpoch} is not strictly greater than previous batch epoch ${lastSeen}`,
        });
        if (stopOnFirstRejection) break;
        continue;
      }
      seenEpochs.set(key, proof.computationEpoch);
    }

    relayCalls++;
    if (shouldVerify(proof)) {
      anchoredDigests.push(proofDigest(proof));
      const previous = acceptedEpochs.get(key);
      if (previous === undefined || proof.computationEpoch > previous) {
        acceptedEpochs.set(key, proof.computationEpoch);
      }
    } else {
      rejections.push({
        agentId: proof.agentId,
        epoch: proof.computationEpoch,
        reason: `synthetic rejection for epoch ${proof.computationEpoch}`,
      });
      if (stopOnFirstRejection) break;
    }
  }

  return {
    summary: {
      totalProcessed,
      acceptedCount: anchoredDigests.length,
      rejectedCount: rejections.length,
      anchoredDigests,
      rejections,
      perAgentLastAcceptedEpoch: Object.fromEntries(acceptedEpochs),
    },
    relayCalls,
  };
}

function createRecordingRelay(): { relay: KiteZKAttestationRelay; calls: RelayCall[] } {
  const calls: RelayCall[] = [];
  const relay = {
    async verifyAttestationProof(proof: AgentExecutionProof): Promise<AttestationVerificationResult> {
      const result: AttestationVerificationResult = shouldVerify(proof)
        ? {
            valid: true,
            attestationDigest: proofDigest(proof),
            epoch: proof.computationEpoch,
            agentId: proof.agentId,
          }
        : {
            valid: false,
            attestationDigest: zeroHash,
            epoch: proof.computationEpoch,
            agentId: proof.agentId,
            rejectionReason: `synthetic rejection for epoch ${proof.computationEpoch}`,
          };
      calls.push({ proof, result });
      return result;
    },
  } as unknown as KiteZKAttestationRelay;
  return { relay, calls };
}

describe('BatchAttestationPipeline randomized summary invariants', () => {
  it('matches the reference model across random batches, flags, and mixed-case agents', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      const agentCount = 1 + randomInt(rng, 4);
      const agents = Array.from({ length: agentCount }, (_, i) => (
        ('0x' + (i + 1).toString(16).padStart(2, '0') + 'AB'.repeat(31)) as Hex
      ));
      const proofCount = randomInt(rng, 15);
      const proofs = Array.from({ length: proofCount }, (_, i) => makeProof(rng, agents, i));
      const strictEpochOrdering = rng() < 0.5;
      const stopOnFirstRejection = rng() < 0.5;

      const { relay, calls } = createRecordingRelay();
      const pipeline = new BatchAttestationPipeline(relay);
      const request = {
        proofs: [...proofs],
        strictEpochOrdering,
        stopOnFirstRejection,
      };
      const snapshot = JSON.stringify(request, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value
      );

      const summary = await pipeline.processBatch(request);
      const expected = expectedFromReference(proofs, strictEpochOrdering, stopOnFirstRejection);

      expect(summary).toEqual(expected.summary);
      expect(calls).toHaveLength(expected.relayCalls);
      expect(JSON.stringify(request, (_key, value) =>
        typeof value === 'bigint' ? value.toString() : value
      )).toBe(snapshot);
      expect(summary.totalProcessed).toBe(summary.acceptedCount + summary.rejectedCount);
      expect(summary.anchoredDigests).toHaveLength(summary.acceptedCount);
      expect(summary.rejections).toHaveLength(summary.rejectedCount);
      expect(summary.anchoredDigests).toEqual(calls.filter(call => call.result.valid).map(call => call.result.attestationDigest));
    }
  });
});
