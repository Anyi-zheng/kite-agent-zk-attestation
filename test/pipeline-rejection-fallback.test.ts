import { describe, it, expect } from "vitest";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import { KiteZKAttestationRelay } from "../src/attestation.js";
import type { AgentExecutionProof } from "../src/types.js";

const proof: AgentExecutionProof = {
  agentId: `0x${"11".repeat(32)}`,
  stateHash: `0x${"22".repeat(32)}`,
  computationEpoch: 7n,
  x402ReceiptHash: `0x${"33".repeat(32)}`,
  zkProof: "0x1234",
};

describe("BatchAttestationPipeline rejection fallback", () => {
  it("uses the fallback reason when a relay rejects without a rejectionReason", async () => {
    const calls: AgentExecutionProof[] = [];
    const relay = {
      async verifyAttestationProof(candidate: AgentExecutionProof) {
        calls.push(candidate);
        return {
          valid: false,
          attestationDigest: `0x${"44".repeat(32)}`,
          agentId: candidate.agentId,
          epoch: candidate.computationEpoch,
        };
      },
    } as unknown as KiteZKAttestationRelay;
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({ proofs: [proof] });

    expect(calls).toEqual([proof]);
    expect(summary).toEqual({
      totalProcessed: 1,
      acceptedCount: 0,
      rejectedCount: 1,
      anchoredDigests: [],
      rejections: [{ agentId: proof.agentId, epoch: proof.computationEpoch, reason: "Unknown validation failure" }],
      perAgentLastAcceptedEpoch: {},
    });
  });

  it("keeps the fallback rejection reason actionable with stopOnFirstRejection", async () => {
    let calls = 0;
    const relay = {
      async verifyAttestationProof(candidate: AgentExecutionProof) {
        calls++;
        return {
          valid: false,
          attestationDigest: `0x${"44".repeat(32)}`,
          agentId: candidate.agentId,
          epoch: candidate.computationEpoch,
        };
      },
    } as unknown as KiteZKAttestationRelay;
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proof, { ...proof, computationEpoch: 8n }],
      stopOnFirstRejection: true,
    });

    expect(calls).toBe(1);
    expect(summary.totalProcessed).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0].reason).toBe("Unknown validation failure");
  });
});
