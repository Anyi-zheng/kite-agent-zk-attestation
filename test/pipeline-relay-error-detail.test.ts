import { describe, expect, it } from "vitest";
import { type Hex, zeroHash } from "viem";
import type { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import type { AgentExecutionProof } from "../src/types.js";

const agentId = ("0x" + "aa".repeat(32)) as Hex;

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: ("0x" + "11".repeat(32)) as Hex,
  computationEpoch,
  x402ReceiptHash: ("0x" + "22".repeat(32)) as Hex,
  zkProof: "0x1234",
});

const relayThrowing = (value: unknown) => ({
  async verifyAttestationProof(): Promise<never> {
    throw value;
  },
}) as unknown as KiteZKAttestationRelay;

describe("BatchAttestationPipeline relay error detail", () => {
  it.each([
    ["a string", "relay offline"],
    ["a plain object", { message: "looks like an error" }],
    ["an Error with an empty message", new Error("")],
  ])("falls back to Unknown error when the relay throws %s", async (_label, thrown) => {
    const summary = await new BatchAttestationPipeline(relayThrowing(thrown)).processBatch({
      proofs: [proofAt(1n), proofAt(2n)],
    });

    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(2);
    expect(summary.rejections).toEqual([
      { agentId, epoch: 1n, reason: "Relay verification error: Unknown error" },
      { agentId, epoch: 2n, reason: "Relay verification error: Unknown error" },
    ]);
  });

  it("keeps zero sentinels and stops the batch for a non-Error throw when requested", async () => {
    const summary = await new BatchAttestationPipeline(relayThrowing("boom")).processBatch({
      proofs: [null as unknown as AgentExecutionProof, proofAt(2n)],
      stopOnFirstRejection: true,
    });

    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      { agentId: zeroHash, epoch: 0n, reason: "Relay verification error: Unknown error" },
    ]);
  });
});
