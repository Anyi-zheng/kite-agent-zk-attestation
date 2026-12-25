import { encodeAbiParameters, keccak256, stringToHex, type Hex } from 'viem';
import { AgentExecutionProofSchema, type AgentExecutionProof } from './types.js';

export interface ProofCompressionMetrics {
  originalByteLength: number;
  compressedByteLength: number;
  compressionRatio: number;
  foldedRecursionDepth: number;
}

export interface ProofBatchCommitment {
  commitment: Hex;
  proofDigests: Hex[];
}

/** Legacy result shape. aggregatedProof is a commitment, never a SNARK proof. */
export interface RecursiveBatchNode {
  nodeId: Hex;
  depth: number;
  aggregatedProof: Hex;
  subProofDigests: Hex[];
}

const itemDomain = keccak256(stringToHex('kite-proof-item-v1'));
const batchDomain = keccak256(stringToHex('kite-proof-batch-v1'));

function checkedProof(raw: AgentExecutionProof): AgentExecutionProof {
  const parseResult = AgentExecutionProofSchema.safeParse(raw);
  if (!parseResult.success) {
    const issues = parseResult.error.issues.map((i) => i.message).join(', ');
    throw new Error(`Invalid attestation proof: ${issues}`);
  }
  return parseResult.data;
}

/** Compute the v1 item digest used in an ordered proof batch. */
export function computeProofItemDigest(raw: AgentExecutionProof): Hex {
  const proof = checkedProof(raw);
  return keccak256(encodeAbiParameters(
    [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }, { type: 'bytes32' }, { type: 'bytes' }],
    [itemDomain, proof.agentId, proof.stateHash, proof.computationEpoch, proof.x402ReceiptHash, proof.zkProof]
  ));
}

/** Rebuild a v1 batch commitment from its ordered item digests. */
export function computeBatchCommitment(proofDigests: readonly Hex[]): Hex {
  if (!Array.isArray(proofDigests) || proofDigests.length === 0) {
    throw new TypeError('Expected a non-empty array of proof digests');
  }
  const count = proofDigests.length;
  const validated: Hex[] = [];
  for (let i = 0; i < count; i++) {
    const digest: Hex = proofDigests[i];
    if (typeof digest !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(digest)) {
      throw new TypeError('Expected a 32-byte proof digest');
    }
    validated.push(digest);
  }
  return keccak256(encodeAbiParameters(
    [{ type: 'bytes32' }, { type: 'uint256' }, { type: 'bytes32[]' }],
    [batchDomain, BigInt(validated.length), validated]
  ));
}

function assertProofArray(proofs: unknown): asserts proofs is readonly AgentExecutionProof[] {
  if (!Array.isArray(proofs)) {
    throw new TypeError('proofs must be an array of AgentExecutionProof');
  }
  // reduce() skips holes and map() preserves them, so a sparse array would either
  // under-count byte metrics or fail later inside ABI encoding. Reject it up front.
  for (let i = 0; i < proofs.length; i++) {
    if (!Object.hasOwn(proofs, i)) {
      throw new TypeError('proofs must not contain empty slots');
    }
  }
}

/**
 * Builds ordered batch commitments. This does not prove execution, verify a
 * proof, compress proofs, or construct a recursive SNARK.
 * The historical class name is retained for source compatibility.
 */
export class SnarkRecursionOptimizer {
  /**
   * The threshold is retained for source compatibility even though this class
   * only builds ordered hash commitments and performs no recursive folding.
   */
  constructor(recursionThreshold = 4) {
    if (!Number.isSafeInteger(recursionThreshold) || recursionThreshold <= 0) {
      throw new RangeError('recursionThreshold must be a positive safe integer');
    }
  }

  /** No compression is performed; byte counts therefore remain equal. */
  public evaluateCompression(proofs: readonly AgentExecutionProof[]): ProofCompressionMetrics {
    assertProofArray(proofs);
    proofs = snapshotProofs(proofs);
    const originalByteLength = proofs.reduce((total, proof) => total + (checkedProof(proof).zkProof.length - 2) / 2, 0);
    return { originalByteLength, compressedByteLength: originalByteLength, compressionRatio: 1, foldedRecursionDepth: 0 };
  }

  /** Commits complete proof bytes and public inputs, preserving batch order and duplicates. */
  public commitProofs(proofs: readonly AgentExecutionProof[]): ProofBatchCommitment {
    assertProofArray(proofs);
    proofs = snapshotProofs(proofs);
    if (proofs.length === 0) throw new Error('Cannot fold an empty proof set');
    const proofDigests = proofs.map(computeProofItemDigest);
    const commitment = computeBatchCommitment(proofDigests);
    return { commitment, proofDigests };
  }

  /** @deprecated Use commitProofs. These legacy fields describe a hash commitment only. */
  public foldProofs(proofs: readonly AgentExecutionProof[]): RecursiveBatchNode {
    const { commitment, proofDigests } = this.commitProofs(proofs);
    return { nodeId: commitment, depth: 0, aggregatedProof: commitment, subProofDigests: proofDigests };
  }
}

/**
 * Copy proof slots by index into a fresh plain array. Reading each slot once
 * and replacing the caller array before map/reduce prevents overridden array
 * methods from skipping proof validation or returning fabricated results.
 */
function snapshotProofs(proofs: readonly AgentExecutionProof[]): AgentExecutionProof[] {
  const snapshot: AgentExecutionProof[] = [];
  const count = proofs.length;
  for (let i = 0; i < count; i++) {
    snapshot.push(proofs[i]);
  }
  return snapshot;
}
