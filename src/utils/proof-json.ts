import { AgentExecutionProofSchema, type AgentExecutionProof } from '../types.js';

/**
 * JSON-safe representation of an execution proof. The bigint
 * `computationEpoch` is encoded as a canonical positive decimal string so it
 * survives JSON.stringify/JSON.parse without losing uint256 precision.
 */
export interface SerializedAgentExecutionProof {
  agentId: string;
  stateHash: string;
  computationEpoch: string;
  x402ReceiptHash: string;
  zkProof: string;
  timestamp?: number;
}

const POSITIVE_DECIMAL = /^[1-9][0-9]{0,77}$/;

function parseProofOrThrow(input: unknown): AgentExecutionProof {
  let parseResult: ReturnType<typeof AgentExecutionProofSchema.safeParse>;
  try {
    parseResult = AgentExecutionProofSchema.safeParse(input);
  } catch {
    throw new Error('Invalid attestation proof: proof fields could not be read');
  }
  if (!parseResult.success) throw parseResult.error;
  return parseResult.data;
}

/** Validates a proof and converts it to a JSON-serializable object. */
export function serializeAgentExecutionProof(proof: unknown): SerializedAgentExecutionProof {
  const validated = parseProofOrThrow(proof);
  const serialized: SerializedAgentExecutionProof = {
    agentId: validated.agentId,
    stateHash: validated.stateHash,
    computationEpoch: validated.computationEpoch.toString(10),
    x402ReceiptHash: validated.x402ReceiptHash,
    zkProof: validated.zkProof,
  };
  if (validated.timestamp !== undefined) {
    serialized.timestamp = validated.timestamp;
  }
  return serialized;
}

/**
 * Restores and validates a proof produced by JSON.parse of the serialized form.
 * The epoch must be a canonical positive decimal string (no sign, whitespace or
 * leading zeroes) and is checked against the schema's uint256 bounds.
 */
export function deserializeAgentExecutionProof(serialized: unknown): AgentExecutionProof {
  if (typeof serialized !== 'object' || serialized === null) {
    throw new TypeError('Serialized proof must be an object');
  }
  let isArray: boolean;
  try {
    isArray = Array.isArray(serialized);
  } catch {
    throw new Error('Invalid attestation proof: proof fields could not be read');
  }
  if (isArray) {
    throw new TypeError('Serialized proof must be an object');
  }
  let agentId: unknown;
  let stateHash: unknown;
  let computationEpoch: unknown;
  let x402ReceiptHash: unknown;
  let zkProof: unknown;
  let timestamp: unknown;
  try {
    ({ agentId, stateHash, computationEpoch, x402ReceiptHash, zkProof, timestamp } = serialized as Record<string, unknown>);
  } catch {
    throw new Error('Invalid attestation proof: proof fields could not be read');
  }
  if (typeof computationEpoch !== 'string' || !POSITIVE_DECIMAL.test(computationEpoch)) {
    throw new Error('computationEpoch must be a canonical positive decimal string');
  }
  const candidate: Record<string, unknown> = {
    agentId,
    stateHash,
    computationEpoch: BigInt(computationEpoch),
    x402ReceiptHash,
    zkProof,
  };
  if (timestamp !== undefined) {
    candidate.timestamp = timestamp;
  }
  return parseProofOrThrow(candidate);
}
