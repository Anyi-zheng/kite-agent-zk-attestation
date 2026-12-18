import { KiteZKAttestationRelay } from "./attestation.js";
import { AgentExecutionProof } from "./types.js";
import { type Hex } from "viem";
import { z } from "zod";

export interface BatchAnchorRequest {
  proofs: AgentExecutionProof[];
  /**
   * When true, verifies that sequential proofs for the same agentId have strictly increasing epochs.
   * If an out-of-order or duplicate epoch occurs within the batch, it is rejected immediately.
   */
  strictEpochOrdering?: boolean;
  /**
   * When true, halts execution on the first rejected attestation proof.
   * Default is false (best-effort partial settlement).
   */
  stopOnFirstRejection?: boolean;
}

export interface BatchAnchorSummary {
  totalProcessed: number;
  acceptedCount: number;
  rejectedCount: number;
  anchoredDigests: Hex[];
  rejections: Array<{
    agentId: Hex;
    epoch: bigint;
    reason: string;
  }>;
  /**
   * Maps each accepted agentId (lowercased) to the highest epoch accepted in this batch.
   * Useful for callers that need to persist or display per-agent sequence progress.
   */
  perAgentLastAcceptedEpoch: Record<string, bigint>;
}

function snapshotProof(input: AgentExecutionProof): { proof: AgentExecutionProof } | { error: unknown } {
  try {
    // Leave non-record inputs to the relay. Projecting an array or Date onto
    // a plain object could turn a schema rejection into an accepted proof.
    if (z.getParsedType(input) !== z.ZodParsedType.object) return { proof: input };

    // All schema fields are scalars. Read them once, including inherited
    // accessors, without spreading extra metadata from caller objects.
    const { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof } = input;
    const proof: AgentExecutionProof = { agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof };
    if ("timestamp" in input) proof.timestamp = input.timestamp;
    return { proof };
  } catch (error) {
    // A throwing accessor on a later record must not defeat stopOnFirstRejection.
    return { error };
  }
}

/**
 * Pipeline processor for high-frequency agent swarm attestations
 */
export class BatchAttestationPipeline {
  private relay: KiteZKAttestationRelay;

  constructor(relay: KiteZKAttestationRelay) {
    if (typeof relay?.verifyAttestationProof !== "function") {
      throw new TypeError("relay must provide a verifyAttestationProof function");
    }
    this.relay = relay;
  }

  public async processBatch(request: BatchAnchorRequest): Promise<BatchAnchorSummary> {
    // Reject non-array input up front: iterating a string or Set would otherwise be
    // reported as a batch of bogus per-character/per-item rejections.
    if (!Array.isArray(request?.proofs)) {
      throw new TypeError("request.proofs must be an array of attestation proofs");
    }

    // 批次开始后策略固定，异步验证期间调用方修改请求不能改变本次处理规则。
    const { strictEpochOrdering, stopOnFirstRejection } = request;
    const summary: BatchAnchorSummary = {
      totalProcessed: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      anchoredDigests: [],
      rejections: [],
      perAgentLastAcceptedEpoch: {},
    };

    // Tracks the highest accepted epoch per agentId in this batch.
    const acceptedEpochs = new Map<string, bigint>();

    // Tracks the highest epoch observed in this batch per agentId if strict ordering is active
    const batchSeenEpochs = new Map<string, bigint>();

    // Capture membership first, then all proof values before the first relay call.
    const batch = [...request.proofs].map(snapshotProof);
    for (const entry of batch) {
      if ("error" in entry) throw entry.error;
      const { proof } = entry;
      summary.totalProcessed++;

      // Strict in-batch monotonicity check
      // Malformed entries skip this check and are rejected by the relay's schema validation
      // instead of crashing the whole batch.
      if (
        strictEpochOrdering &&
        typeof proof?.agentId === "string" &&
        typeof proof.computationEpoch === "bigint"
      ) {
        const lastSeen = batchSeenEpochs.get(proof.agentId.toLowerCase());
        if (lastSeen !== undefined && proof.computationEpoch <= lastSeen) {
          summary.rejectedCount++;
          summary.rejections.push({
            agentId: proof.agentId,
            epoch: proof.computationEpoch,
            reason: `Strict ordering violation: epoch ${proof.computationEpoch} is not strictly greater than previous batch epoch ${lastSeen}`,
          });

          if (stopOnFirstRejection) {
            break;
          }
          continue;
        }
        batchSeenEpochs.set(proof.agentId.toLowerCase(), proof.computationEpoch);
      }

      const res = await this.relay.verifyAttestationProof(proof);
      if (res.valid) {
        summary.acceptedCount++;
        summary.anchoredDigests.push(res.attestationDigest);
        const key = proof.agentId.toLowerCase();
        batchSeenEpochs.set(key, proof.computationEpoch);
        const previous = acceptedEpochs.get(key);
        if (previous === undefined || proof.computationEpoch > previous) {
          acceptedEpochs.set(key, proof.computationEpoch);
        }
      } else {
        summary.rejectedCount++;
        summary.rejections.push({
          agentId: res.agentId,
          epoch: res.epoch,
          reason: res.rejectionReason ?? "Unknown validation failure",
        });

        if (stopOnFirstRejection) {
          break;
        }
      }
    }

    for (const [agentId, epoch] of acceptedEpochs) {
      summary.perAgentLastAcceptedEpoch[agentId] = epoch;
    }

    return summary;
  }
}
