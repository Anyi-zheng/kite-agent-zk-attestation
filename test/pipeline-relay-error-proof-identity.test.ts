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

const failingRelay = {
  async verifyAttestationProof() {
    throw new Error("relay offline");
  },
} as unknown as KiteZKAttestationRelay;

describe("BatchAttestationPipeline rejection proof identity", () => {
  it("records zero sentinels for unreadable identity fields instead of aborting the batch", async () => {
    const unreadable = {
      get agentId(): Hex {
        throw new Error("unreadable agentId");
      },
      get computationEpoch(): bigint {
        throw new Error("unreadable computationEpoch");
      },
    } as unknown as AgentExecutionProof;

    const summary = await new BatchAttestationPipeline(failingRelay).processBatch({
      proofs: [unreadable, proofAt(2n)],
    });

    expect(summary.totalProcessed).toBe(2);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(2);
    expect(summary.rejections).toEqual([
      {
        agentId: zeroHash,
        epoch: 0n,
        reason: "Relay verification error: relay offline",
      },
      {
        agentId,
        epoch: 2n,
        reason: "Relay verification error: relay offline",
      },
    ]);
  });

  it("validates the single read of each identity field so an accessor cannot inject an invalid ID", async () => {
    let agentReads = 0;
    let epochReads = 0;
    const proof = {
      get agentId(): Hex {
        agentReads++;
        return agentReads === 1 ? agentId : ("not-a-digest" as Hex);
      },
      get computationEpoch(): bigint {
        epochReads++;
        return epochReads === 1 ? 7n : "7" as unknown as bigint;
      },
    } as unknown as AgentExecutionProof;

    const summary = await new BatchAttestationPipeline(failingRelay).processBatch({
      proofs: [proof],
    });

    expect(agentReads).toBe(1);
    expect(epochReads).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 7n,
        reason: "Relay verification error: relay offline",
      },
    ]);
  });

  it("treats a revoked proxy proof as unreadable identity", async () => {
    const { proxy, revoke } = Proxy.revocable({ ...proofAt(1n) }, {});
    revoke();

    const summary = await new BatchAttestationPipeline(failingRelay).processBatch({
      proofs: [proxy as AgentExecutionProof],
    });

    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId: zeroHash,
        epoch: 0n,
        reason: "Relay verification error: relay offline",
      },
    ]);
  });
});
