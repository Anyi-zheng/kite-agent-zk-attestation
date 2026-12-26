import { describe, it, expect, vi } from "vitest";
import { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import { type Hex } from "viem";
import type { AgentExecutionProof } from "../src/types.js";

const agentId = (`0x${"aa".repeat(32)}`) as Hex;

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: `0x${"11".repeat(32)}`,
  computationEpoch,
  x402ReceiptHash: `0x${"22".repeat(32)}`,
  zkProof: "0x1234",
});

describe("stopping on strict ordering violations", () => {
  it("halts before later proofs when stopOnFirstRejection is enabled", async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const verify = vi.spyOn(relay, "verifyAttestationProof");
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(5n), proofAt(4n), proofAt(6n)],
      strictEpochOrdering: true,
      stopOnFirstRejection: true,
    });

    expect(verify.mock.calls.map(([proof]) => (proof as AgentExecutionProof).computationEpoch)).toEqual([5n]);
    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 4n,
        reason:
          "Strict ordering violation: epoch 4 is not strictly greater than previous batch epoch 5",
      },
    ]);
    expect(summary.anchoredDigests).toHaveLength(1);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentId.toLowerCase()]: 5n });
  });

  it("continues past a strict ordering violation when stopOnFirstRejection is disabled", async () => {
    const relay = new KiteZKAttestationRelay(undefined, () => true);
    const pipeline = new BatchAttestationPipeline(relay);

    const summary = await pipeline.processBatch({
      proofs: [proofAt(5n), proofAt(4n), proofAt(6n)],
      strictEpochOrdering: true,
    });

    expect(summary.totalProcessed).toBe(3);
    expect(summary.acceptedCount).toBe(2);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.perAgentLastAcceptedEpoch).toEqual({ [agentId.toLowerCase()]: 6n });
  });
});
