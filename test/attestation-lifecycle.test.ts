import { describe, it, expect } from "vitest";
import { type Hex } from "viem";
import {
  AgentStateTree,
  verifyInclusionPath,
} from "../src/state-tree.js";
import { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import { SnarkRecursionOptimizer } from "../src/optimizer.js";
import { AttestationPrunerDaemon } from "../src/pruner.js";
import {
  KITE_TESTNET_CONFIG,
  type AgentExecutionProof,
} from "../src/types.js";

const action = (byte: string): Hex =>
  `0x${byte.repeat(32)}` as Hex;

describe("local attestation lifecycle", () => {
  it("links state disclosures, verification, commitments and retention pruning", async () => {
    const actions: Hex[] = [action("11"), action("22"), action("33")];
    const tree = new AgentStateTree(actions);
    const stateRoot = tree.getRoot();

    // Every disclosed action verifies against the same independently read root.
    for (const [index, leaf] of actions.entries()) {
      expect(
        verifyInclusionPath(leaf, tree.getInclusionPath(index), stateRoot)
      ).toBe(true);
    }
    expect(
      verifyInclusionPath(action("44"), tree.getInclusionPath(0), stateRoot)
    ).toBe(false);

    const agentId = action("aa");
    const proofs: AgentExecutionProof[] = [1n, 2n].map((computationEpoch) => ({
      agentId,
      stateHash: stateRoot,
      computationEpoch,
      x402ReceiptHash: action("bb"),
      zkProof: "0x1234567890abcdef",
    }));

    // Local fixture only: checks public-input binding, not a real SNARK.
    let verifierCalls = 0;
    const relay = new KiteZKAttestationRelay(
      KITE_TESTNET_CONFIG,
      (proof, inputs) => {
        verifierCalls++;
        return (
          inputs[0] === proof.agentId &&
          inputs[1] === stateRoot &&
          inputs[3] === proof.x402ReceiptHash
        );
      }
    );
    const pipeline = new BatchAttestationPipeline(relay);
    const summary = await pipeline.processBatch({
      proofs,
      strictEpochOrdering: true,
    });

    expect(summary).toMatchObject({
      totalProcessed: 2,
      acceptedCount: 2,
      rejectedCount: 0,
      rejections: [],
    });
    expect(summary.anchoredDigests).toEqual(
      proofs.map((proof) => relay.computeAttestationDigest(proof))
    );
    expect(summary.perAgentLastAcceptedEpoch[agentId.toLowerCase()]).toBe(2n);
    expect(relay.lastAcceptedEpoch(agentId)).toBe(2n);
    expect(verifierCalls).toBe(2);

    // Accepted proofs can be ordered into a separate storage commitment.
    const optimizer = new SnarkRecursionOptimizer();
    const commitment = optimizer.commitProofs(proofs);
    expect(commitment.proofDigests).toHaveLength(2);
    expect(commitment.commitment).toMatch(/^0x[0-9a-f]{64}$/);

    // Pruning consumes the relay digests and keeps only the retained epoch.
    const pruner = new AttestationPrunerDaemon();
    for (const [index, proof] of proofs.entries()) {
      pruner.recordAttestation({
        agentId: proof.agentId,
        epoch: proof.computationEpoch,
        anchoredTimestamp: Date.now(),
        attestationDigest: summary.anchoredDigests[index],
      });
    }
    const filter = { targetAgentIds: [agentId], retentionEpochThreshold: 2n };
    const preview = pruner.previewPrune(filter);
    expect(preview).toMatchObject({
      scannedCount: 2,
      prunedCount: 1,
      retainedCount: 1,
      prunedEpochs: [{ agentId, epoch: 1n }],
    });
    expect(pruner.getRecordCount()).toBe(2);
    expect(pruner.prune(filter)).toEqual(preview);
    expect(pruner.getRecords()).toMatchObject([
      {
        agentId,
        epoch: 2n,
        attestationDigest: summary.anchoredDigests[1],
      },
    ]);
  });
});
