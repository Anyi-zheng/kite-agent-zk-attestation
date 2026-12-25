import { describe, expect, it } from "vitest";
import type { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import type { AgentExecutionProof } from "../src/types.js";

const proof: AgentExecutionProof = {
  agentId: `0x${"11".repeat(32)}`,
  stateHash: `0x${"22".repeat(32)}`,
  computationEpoch: 7n,
  x402ReceiptHash: `0x${"33".repeat(32)}`,
  zkProof: "0x1234",
};

function rejectingRelay(rejectionReason: unknown) {
  return {
    async verifyAttestationProof(candidate: AgentExecutionProof) {
      return {
        valid: false,
        attestationDigest: `0x${"44".repeat(32)}`,
        agentId: candidate.agentId,
        epoch: candidate.computationEpoch,
        rejectionReason,
      };
    },
  } as unknown as KiteZKAttestationRelay;
}

describe("BatchAttestationPipeline empty rejection reason fallback", () => {
  it.each([
    ["empty string", ""],
    ["whitespace-only string", "   \t\n"],
    ["non-string", { message: "bad type" }],
  ])("uses the fallback reason for %s", async (_label, rejectionReason) => {
    const summary = await new BatchAttestationPipeline(rejectingRelay(rejectionReason)).processBatch({
      proofs: [proof],
    });

    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      { agentId: proof.agentId, epoch: proof.computationEpoch, reason: "Unknown validation failure" },
    ]);
  });

  it("preserves a non-empty rejection reason unchanged", async () => {
    const reason = "Schema validation failed: agentId: bad digest";
    const summary = await new BatchAttestationPipeline(rejectingRelay(reason)).processBatch({
      proofs: [proof],
    });

    expect(summary.rejections).toEqual([
      { agentId: proof.agentId, epoch: proof.computationEpoch, reason },
    ]);
  });
});
