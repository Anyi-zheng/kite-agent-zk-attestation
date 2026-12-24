import { describe, expect, it } from "vitest";
import { BatchAttestationPipeline, type AttestationProofRelay } from "../src/pipeline.js";
import { KiteZKAttestationRelay } from "../src/attestation.js";
import { type AgentExecutionProof, KITE_TESTNET_CONFIG } from "../src/types.js";

const proof: AgentExecutionProof = {
  agentId: `0x${"11".repeat(32)}`,
  stateHash: `0x${"22".repeat(32)}`,
  computationEpoch: 7n,
  x402ReceiptHash: `0x${"33".repeat(32)}`,
  zkProof: "0x1234",
};

describe("BatchAttestationPipeline relay dependency", () => {
  it("accepts a minimal relay implementation without unsafe casts", async () => {
    const seen: AgentExecutionProof[] = [];
    const relay: AttestationProofRelay = {
      async verifyAttestationProof(candidate) {
        seen.push(candidate);
        return {
          valid: true,
          attestationDigest: candidate.stateHash,
          epoch: candidate.computationEpoch,
          agentId: candidate.agentId,
        };
      },
    };

    const summary = await new BatchAttestationPipeline(relay).processBatch({ proofs: [proof] });

    expect(seen).toEqual([proof]);
    expect(summary.acceptedCount).toBe(1);
    expect(summary.anchoredDigests).toEqual([proof.stateHash]);
    expect(summary.perAgentLastAcceptedEpoch[proof.agentId.toLowerCase()]).toBe(7n);
  });

  it("accepts the concrete relay as an implementation of the interface", () => {
    const relay: AttestationProofRelay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    expect(new BatchAttestationPipeline(relay)).toBeInstanceOf(BatchAttestationPipeline);
  });
});
