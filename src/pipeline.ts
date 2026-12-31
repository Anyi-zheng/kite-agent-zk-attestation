import { type AgentExecutionProof, AgentExecutionProofSchema, type AttestationVerificationResult } from "./types.js";
import { zeroHash, type Hex } from "viem";

/** Minimal relay surface used by the pipeline; any compatible verifier can be injected. */
export interface AttestationProofRelay {
  verifyAttestationProof(rawProof: AgentExecutionProof): Promise<AttestationVerificationResult>;
}

export interface BatchAnchorRequest {
  proofs: readonly AgentExecutionProof[];
  /**
   * When true, verifies that sequential proofs for the same agentId have strictly increasing epochs.
   * Each agentId has its own sequence; epochs of different agents are independent.
   * If an out-of-order or duplicate epoch occurs within the batch, it is rejected immediately.
   */
  strictEpochOrdering?: boolean;
  /**
   * When true, halts execution on the first rejected attestation proof or
   * strict epoch-ordering violation. Default is false (best-effort partial settlement).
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
   * A later accepted proof for the same agent with a lower epoch never lowers this value.
   * Useful for callers that need to persist or display per-agent sequence progress.
   */
  perAgentLastAcceptedEpoch: Record<string, bigint>;
}

/**
 * Pipeline processor for high-frequency agent swarm attestations
 */
export class BatchAttestationPipeline {
  private readonly verifyAttestationProof: AttestationProofRelay["verifyAttestationProof"];

  constructor(relay: AttestationProofRelay) {
    const verifyAttestationProof = relay?.verifyAttestationProof;
    if (typeof verifyAttestationProof !== "function") {
      throw new TypeError("relay must provide a verifyAttestationProof function");
    }
    // Capture and bind the checked method once so replacing or shadowing the relay
    // property after construction cannot bypass validation or swap verifiers mid-batch.
    this.verifyAttestationProof = verifyAttestationProof.bind(relay);
  }

  public async processBatch(request: BatchAnchorRequest): Promise<BatchAnchorSummary> {
    // Reject non-array input up front: iterating a string or Set would otherwise be
    // reported as a batch of bogus per-character/per-item rejections. Read the
    // property once so a getter cannot return a different array than the validated one.
    const proofs = request?.proofs;
    if (!Array.isArray(proofs)) {
      throw new TypeError("request.proofs must be an array of attestation proofs");
    }

    // 批次开始后策略固定，异步验证期间调用方修改请求不能改变本次处理规则。
    const { strictEpochOrdering, stopOnFirstRejection } = request;
    // A non-boolean string such as "false" is truthy and would silently enable a policy.
    for (const [field, value] of [
      ["strictEpochOrdering", strictEpochOrdering],
      ["stopOnFirstRejection", stopOnFirstRejection],
    ] as const) {
      if (value !== undefined && typeof value !== "boolean") {
        throw new TypeError(`${field} must be a boolean when provided`);
      }
    }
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

    // Iterate over a copy taken before the first await, so a caller that drains or refills
    // its queue while proofs are being verified cannot change which proofs this batch covers.
    for (const proof of [...proofs]) {
      summary.totalProcessed++;

      // Strict in-batch monotonicity check. Only a schema-valid proof may establish
      // the sequence; malformed entries fall through to the relay, which rejects them
      // with a schema reason instead of letting them suppress later valid proofs.
      const parsedProof = strictEpochOrdering ? AgentExecutionProofSchema.safeParse(proof) : undefined;
      if (parsedProof?.success) {
        const agentId = parsedProof.data.agentId as Hex;
        const epoch = parsedProof.data.computationEpoch;
        const lastSeen = batchSeenEpochs.get(agentId.toLowerCase());
        if (lastSeen !== undefined && epoch <= lastSeen) {
          summary.rejectedCount++;
          summary.rejections.push({
            agentId,
            epoch,
            reason: `Strict ordering violation: epoch ${epoch} is not strictly greater than previous batch epoch ${lastSeen}`,
          });

          if (stopOnFirstRejection) {
            break;
          }
          continue;
        }
        batchSeenEpochs.set(agentId.toLowerCase(), epoch);
      }

      let res: AttestationVerificationResult;
      try {
        res = await this.verifyAttestationProof(proof);
        if (res === null || typeof res !== "object") {
          throw new TypeError("relay returned an invalid verification result");
        }
      } catch (error) {
        summary.rejectedCount++;
        const { agentId, epoch } = readRejectionIdentity(proof);
        const detail = error instanceof Error && error.message ? error.message : "Unknown error";
        summary.rejections.push({
          agentId,
          epoch,
          reason: `Relay verification error: ${detail}`,
        });

        if (stopOnFirstRejection) {
          break;
        }
        continue;
      }
      if (res.valid) {
        summary.acceptedCount++;
        summary.anchoredDigests.push(res.attestationDigest);
        // await 期间原证明对象可能已被调用方复用，归因只能使用中继实际验证的结果。
        // Use the verified result metadata so caller getters cannot desync batch
        // accounting from the proof the relay actually accepted.
        const key = res.agentId.toLowerCase();
        batchSeenEpochs.set(key, res.epoch);
        const previous = acceptedEpochs.get(key);
        if (previous === undefined || res.epoch > previous) {
          acceptedEpochs.set(key, res.epoch);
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

function readRejectionIdentity(proof: unknown): { agentId: Hex; epoch: bigint } {
  let agentId: unknown;
  let epoch: unknown;
  if ((typeof proof === "object" && proof !== null) || typeof proof === "function") {
    // A proof with a throwing accessor or revoked proxy must not abort the batch
    // while its rejection entry is being assembled, and each field is read once so
    // an accessor cannot pass validation then return a different value.
    try {
      agentId = (proof as { agentId?: unknown }).agentId;
    } catch {
      agentId = undefined;
    }
    try {
      epoch = (proof as { computationEpoch?: unknown }).computationEpoch;
    } catch {
      epoch = undefined;
    }
  }
  return {
    agentId: typeof agentId === "string" && /^0x[0-9a-fA-F]{64}$/.test(agentId)
      ? agentId as Hex
      : zeroHash,
    epoch: typeof epoch === "bigint" ? epoch : 0n,
  };
}
