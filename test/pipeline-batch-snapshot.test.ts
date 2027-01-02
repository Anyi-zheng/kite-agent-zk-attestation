import { describe, it, expect } from "vitest";
import { KiteZKAttestationRelay } from "../src/attestation.js";
import { BatchAttestationPipeline } from "../src/pipeline.js";
import { AgentExecutionProof, KITE_TESTNET_CONFIG } from "../src/types.js";

const proofAt = (computationEpoch: bigint): AgentExecutionProof => ({
  agentId: `0x${"aa".repeat(32)}`,
  stateHash: `0x${"11".repeat(32)}`,
  computationEpoch,
  x402ReceiptHash: `0x${"22".repeat(32)}`,
  zkProof: "0x1234567890abcdef",
});

describe("BatchAttestationPipeline batch membership", () => {
  const mutations: Array<[string, (queue: AgentExecutionProof[]) => void]> = [
    ["drained", (queue) => { queue.length = 0; }],
    ["appended to", (queue) => { queue.push(proofAt(4n)); }],
    ["shifted", (queue) => { queue.shift(); }],
  ];

  it.each(mutations)(
    "processes exactly the submitted proofs when the caller's array is %s mid-batch",
    async (_label, mutate) => {
      const verifiedEpochs: bigint[] = [];
      const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => {
        verifiedEpochs.push(proof.computationEpoch);
        return true;
      });
      const queue = [proofAt(1n), proofAt(2n), proofAt(3n)];

      const pending = new BatchAttestationPipeline(relay).processBatch({ proofs: queue });
      mutate(queue);
      const summary = await pending;

      expect(verifiedEpochs).toEqual([1n, 2n, 3n]);
      expect(summary.totalProcessed).toBe(3);
      expect(summary.acceptedCount).toBe(3);
      expect(summary.rejectedCount).toBe(0);
    }
  );

  it.each([true, false])(
    "keeps queued proof values when the producer reuses a record (strict=%s)",
    async (strictEpochOrdering) => {
      const verified: AgentExecutionProof[] = [];
      const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, (proof) => {
        verified.push(proof);
        return true;
      });
      const queued = { ...proofAt(2n), timestamp: 123 };
      const proofs = [proofAt(1n), queued, proofAt(3n)];
      const expected = proofs.map(proof => ({ ...proof }));

      const pending = new BatchAttestationPipeline(relay).processBatch({ proofs, strictEpochOrdering });
      // The first relay call has yielded. The second proof has not reached the relay yet.
      Object.assign(queued, { computationEpoch: 20n, zkProof: "0xabcd", timestamp: 456 });
      const summary = await pending;

      expect(verified).toEqual(expected);
      expect(summary.rejections).toEqual([]);
      expect(summary.anchoredDigests).toEqual(expected.map(proof => relay.computeAttestationDigest(proof)));
      expect(summary.perAgentLastAcceptedEpoch[queued.agentId]).toBe(3n);
      expect(relay.lastAcceptedEpoch(queued.agentId)).toBe(3n);
    }
  );

  it("keeps a queued schema failure even if the caller repairs the proof later", async () => {
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const queued = proofAt(2n);
    queued.zkProof = "0x1";
    const pending = new BatchAttestationPipeline(relay).processBatch({
      proofs: [proofAt(1n), queued, proofAt(3n)], stopOnFirstRejection: true,
    });
    queued.zkProof = "0x12";
    const summary = await pending;

    expect(summary.totalProcessed).toBe(2);
    expect(summary.rejections[0].reason).toContain("Schema validation failed");
    expect(relay.lastAcceptedEpoch(queued.agentId)).toBe(1n);
  });

  it("captures inherited fields without copying unrelated metadata", async () => {
    const queued = Object.create(proofAt(2n)) as AgentExecutionProof;
    Object.defineProperty(queued, "metadata", {
      enumerable: true,
      get() { throw new Error("not part of a proof"); },
    });
    const relay = new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true);
    const pending = new BatchAttestationPipeline(relay).processBatch({ proofs: [proofAt(1n), queued] });
    queued.computationEpoch = 9n;
    expect((await pending).acceptedCount).toBe(2);
    expect(relay.lastAcceptedEpoch(queued.agentId)).toBe(2n);
  });

  it("preserves schema rejection of non-records and defers accessor errors until reached", async () => {
    const pipeline = new BatchAttestationPipeline(new KiteZKAttestationRelay(KITE_TESTNET_CONFIG, () => true));
    const invalid = Object.assign([], proofAt(1n));
    const unreadable = Object.defineProperty(proofAt(2n), "zkProof", {
      get() { throw new Error("unreadable payload"); },
    });
    const proofs = [invalid, unreadable];
    const summary = await pipeline.processBatch({ proofs, stopOnFirstRejection: true });
    expect(summary.totalProcessed).toBe(1);
    expect(summary.rejections[0].reason).toContain("Schema validation failed");
    await expect(pipeline.processBatch({ proofs })).rejects.toThrow("unreadable payload");
  });
});
