import { describe, expect, it } from "vitest";
import { type Hex, zeroHash } from "viem";
import type { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline, type BatchAnchorRequest } from "../src/pipeline.js";
import type { AgentExecutionProof } from "../src/types.js";

const agentId = ("0x" + "aa".repeat(32)) as Hex;

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId,
  stateHash: ("0x" + "11".repeat(32)) as Hex,
  computationEpoch,
  x402ReceiptHash: ("0x" + "22".repeat(32)) as Hex,
  zkProof: "0x1234",
});

describe("BatchAttestationPipeline relay failures", () => {
  it("records thrown and malformed relay results as rejections and keeps processing", async () => {
    const verifiedEpochs: bigint[] = [];
    const acceptedDigest = ("0x" + "44".repeat(32)) as Hex;
    // Stand-in relay: throws, returns a non-object, and accepts a later proof.
    const relay = {
      async verifyAttestationProof(candidate: AgentExecutionProof) {
        verifiedEpochs.push(candidate.computationEpoch);
        if (candidate.computationEpoch === 1n) throw new Error("relay offline");
        if (candidate.computationEpoch === 2n) return null;
        return {
          valid: true,
          attestationDigest: acceptedDigest,
          epoch: candidate.computationEpoch,
          agentId: candidate.agentId,
        };
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(1n), proofAt(2n), proofAt(3n)],
    });

    expect(verifiedEpochs).toEqual([1n, 2n, 3n]);
    expect(summary.totalProcessed).toBe(3);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(2);
    expect(summary.anchoredDigests).toEqual([acceptedDigest]);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 1n,
        reason: "Relay verification error: relay offline",
      },
      {
        agentId,
        epoch: 2n,
        reason: "Relay verification error: relay returned an invalid verification result",
      },
    ]);
  });

  it("stops at the first relay error when stopOnFirstRejection is enabled", async () => {
    const verifiedEpochs: bigint[] = [];
    const relay = {
      async verifyAttestationProof(candidate: AgentExecutionProof) {
        verifiedEpochs.push(candidate.computationEpoch);
        throw new Error("relay offline");
      },
    } as unknown as KiteZKAttestationRelay;
    const request: BatchAnchorRequest = {
      proofs: [proofAt(1n), proofAt(2n)],
      stopOnFirstRejection: true,
    };

    const summary = await new BatchAttestationPipeline(relay).processBatch(request);

    expect(verifiedEpochs).toEqual([1n]);
    expect(summary.totalProcessed).toBe(1);
    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0]?.reason).toContain("relay offline");
  });

  it("rejects malformed accepted results and continues with later proofs", async () => {
    const acceptedDigest = ("0x" + "44".repeat(32)) as Hex;
    const relay = {
      async verifyAttestationProof(candidate: AgentExecutionProof) {
        if (candidate.computationEpoch === 1n) {
          return {
            valid: true,
            agentId: undefined,
            epoch: "1",
            attestationDigest: "not-a-digest",
          };
        }
        return {
          valid: true,
          agentId: candidate.agentId,
          epoch: candidate.computationEpoch,
          attestationDigest: acceptedDigest,
        };
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(1n), proofAt(2n)],
    });

    expect(summary.acceptedCount).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([acceptedDigest]);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 1n,
        reason: "Relay verification error: relay returned an invalid verification result",
      },
    ]);
  });

  it("rejects malformed rejected results instead of copying unsafe metadata", async () => {
    const relay = {
      async verifyAttestationProof() {
        return {
          valid: false,
          agentId,
          epoch: 1n,
          attestationDigest: ("0x" + "44".repeat(32)) as Hex,
          rejectionReason: { message: "bad type" },
        };
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs: [proofAt(1n)] });

    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 1n,
        reason: "Relay verification error: relay returned an invalid verification result",
      },
    ]);
  });

  it("contains errors raised while reading relay result fields", async () => {
    const relay = {
      async verifyAttestationProof() {
        return {
          get valid() {
            throw new Error("result metadata is unavailable");
          },
        };
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs: [proofAt(1n)] });

    expect(summary.acceptedCount).toBe(0);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections).toEqual([
      {
        agentId,
        epoch: 1n,
        reason: "Relay verification error: result metadata is unavailable",
      },
    ]);
  });

  it("uses zero sentinels when the failing proof is not a well-formed object", async () => {
    const throwingRelay = {
      async verifyAttestationProof() {
        throw new Error("unexpected failure");
      },
    } as unknown as KiteZKAttestationRelay;

    const summary = await new BatchAttestationPipeline(throwingRelay).processBatch({
      proofs: [null as unknown as AgentExecutionProof],
    });

    expect(summary.totalProcessed).toBe(1);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.rejections[0]).toMatchObject({
      agentId: zeroHash,
      epoch: 0n,
    });
    expect(summary.rejections[0]?.reason).toBe("Relay verification error: unexpected failure");
  });
});
