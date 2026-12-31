import {
  encodePacked,
  keccak256,
  type Hex,
  toHex,
  pad,
  zeroHash,
  isAddress,
  zeroAddress,
} from 'viem';
import {
  AgentExecutionProof,
  AgentExecutionProofSchema,
  AttestationVerificationResult,
  KiteNetworkConfig,
  KITE_TESTNET_CONFIG,
} from './types.js';

/** Implementations must bind the proof to these exact public inputs. */
export type AttestationProofVerifier = (
  proof: AgentExecutionProof,
  publicInputs: readonly [Hex, Hex, Hex, Hex]
) => boolean | Promise<boolean>;

function formatSchemaIssues(issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string }>): string {
  return issues.map(({ path, message }) => {
    const field = path.join('.') || 'proof';
    return message.startsWith(`${field} `) ? message : `${field}: ${message}`;
  }).join(', ');
}

/**
 * Validates a proof at a public boundary. Every method that turns a proof into
 * digest or verifier bytes must call this first: `toHex` treats a non-bigint
 * epoch as UTF-8 text, so an unchecked JSON-decoded epoch would silently format
 * public inputs for a different epoch.
 */
function parseProofOrThrow(raw: unknown): AgentExecutionProof {
  const parseResult = AgentExecutionProofSchema.safeParse(raw);
  if (!parseResult.success) {
    throw new Error(`Invalid attestation proof: ${formatSchemaIssues(parseResult.error.issues)}`);
  }
  return parseResult.data;
}

function validateNetworkConfig(config: KiteNetworkConfig): void {
  if (typeof config.name !== 'string' || !config.name.trim()) {
    throw new Error('Network name must not be empty');
  }
  if (/[\u0000-\u001F\u007F-\u009F]/.test(config.name)) {
    throw new Error('Network name must not contain control characters');
  }
  if (!Number.isSafeInteger(config.chainId) || config.chainId <= 0) {
    throw new Error('Network chain ID must be a positive safe integer');
  }
  // Strict mode: lowercase/uppercase addresses pass, mixed-case must carry a valid EIP-55 checksum.
  if (typeof config.contractAddress !== 'string' || !isAddress(config.contractAddress, { strict: true })) {
    throw new Error('Network contract address must be a 20-byte hex address with a valid EIP-55 checksum');
  }
  if (config.contractAddress.toLowerCase() === zeroAddress) {
    throw new Error('Network contract address must not be the zero address');
  }
  for (const [field, value] of [['RPC', config.rpcUrl], ['Facilitator', config.facilitatorUrl]] as const) {
    // URL 会隐式调用对象的 toString；端点必须是不可变字符串，不能在快照中保留外部可变引用。
    if (typeof value !== 'string') {
      throw new TypeError(`${field} URL must be a string`);
    }
    if (/[\u0000-\u001F\u007F\s]/.test(value)) {
      throw new Error(`${field} URL must not contain whitespace or control characters`);
    }
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`${field} URL must be an absolute HTTP(S) URL`);
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error(`${field} URL must be an HTTP(S) URL without credentials`);
    }
  }
}

function assertAgentId(agentId: unknown): asserts agentId is Hex {
  if (typeof agentId !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(agentId)) {
    throw new Error('agentId must be a 32-byte hex string');
  }
}

export class KiteZKAttestationRelay {
  private config: KiteNetworkConfig;
  private knownEpochs: Map<string, bigint> = new Map();
  // 只保留进行中的验证；同一Agent共享身份，重置时移除身份以失效旧结果。
  private pendingVerifications = new Map<string, { active: number }>();

  constructor(
    config: KiteNetworkConfig = KITE_TESTNET_CONFIG,
    private readonly verifyProof?: AttestationProofVerifier
  ) {
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      throw new TypeError('Network config must be an object');
    }
    if (verifyProof !== undefined && typeof verifyProof !== 'function') {
      throw new TypeError('Proof verifier must be a function when provided');
    }
    // 配置字段可能来自 getter；校验和保存必须使用同一次读取，不能因展开丢字段。
    const configSnapshot: KiteNetworkConfig = {
      name: config.name,
      chainId: config.chainId,
      rpcUrl: config.rpcUrl,
      contractAddress: config.contractAddress,
      facilitatorUrl: config.facilitatorUrl,
    };
    validateNetworkConfig(configSnapshot);
    this.config = configSnapshot;
  }

  /**
   * Reads and validates a proof for digest/public-input encoding. A proof with
   * throwing accessors or a revoked proxy is reported as invalid instead of
   * leaking an arbitrary property-access error from a public boundary.
   */
  private parseProofOrThrowSafe(proof: unknown): AgentExecutionProof {
    try {
      return parseProofOrThrow(proof);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Invalid attestation proof:')) {
        throw error;
      }
      throw new Error('Invalid attestation proof: proof fields could not be read');
    }
  }

  /**
   * Computes the deterministic keccak256 attestation digest.
   * Validates the proof shape first so malformed inputs fail with a clear message
   * instead of propagating low-level ABI encoding errors.
   */
  public computeAttestationDigest(proof: AgentExecutionProof): Hex {
    const validated = this.parseProofOrThrowSafe(proof);
    return keccak256(
      encodePacked(
        ['bytes32', 'bytes32', 'uint256', 'bytes32'],
        [validated.agentId, validated.stateHash, validated.computationEpoch, validated.x402ReceiptHash]
      )
    );
  }

  /**
   * Validates local schema, epoch monotonic progression, and cryptographic bounds
   */
  public async verifyAttestationProof(
    rawProof: unknown
  ): Promise<AttestationVerificationResult> {
    let parseResult: ReturnType<typeof AgentExecutionProofSchema.safeParse>;
    try {
      parseResult = AgentExecutionProofSchema.safeParse(rawProof);
    } catch {
      // A proof object with a throwing accessor or revoked proxy is still an
      // invalid proof: fail closed with the same zero sentinels as schema errors.
      return {
        valid: false,
        attestationDigest: zeroHash,
        epoch: 0n,
        agentId: zeroHash,
        rejectionReason: 'Schema validation failed: proof fields could not be read',
      };
    }
    if (!parseResult.success) {
      return {
        valid: false,
        // Use 32-byte zero sentinels so rejected results remain valid bytes32 values
        // for logging, ABI encoding and on-chain anchoring paths.
        attestationDigest: zeroHash,
        epoch: 0n,
        agentId: zeroHash,
        // Zod type errors such as "Required" do not say which field failed, so prefix the path.
        rejectionReason: `Schema validation failed: ${formatSchemaIssues(parseResult.error.issues)}`,
      };
    }

    // 验证器只能消费固定输入，不能改写已计算摘要所对应的证明与 epoch。
    const proof = Object.freeze(parseResult.data);
    const digest = this.computeAttestationDigest(proof);
    const lastEpoch = this.knownEpochs.get(proof.agentId.toLowerCase()) ?? 0n;

    if (proof.computationEpoch <= lastEpoch) {
      return {
        valid: false,
        attestationDigest: digest,
        epoch: proof.computationEpoch,
        agentId: proof.agentId,
        rejectionReason: `Epoch rollback or replay detected: current epoch ${proof.computationEpoch} <= registered ${lastEpoch}`,
      };
    }

    if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(proof.zkProof)) {
      return {
        valid: false,
        attestationDigest: digest,
        epoch: proof.computationEpoch,
        agentId: proof.agentId,
        rejectionReason: 'Invalid ZK proof payload byte length',
      };
    }

    if (!this.verifyProof) {
      return { valid: false, attestationDigest: digest, epoch: proof.computationEpoch,
        agentId: proof.agentId, rejectionReason: 'No proof verifier configured' };
    }
    const agentKey = proof.agentId.toLowerCase();
    const generation = this.pendingVerifications.get(agentKey) ?? { active: 0 };
    this.pendingVerifications.set(agentKey, generation);
    generation.active++;
    try {
      try {
        if (await this.verifyProof(proof, Object.freeze(this.generateVerifierPublicInputs(proof))) !== true) {
          return { valid: false, attestationDigest: digest, epoch: proof.computationEpoch,
            agentId: proof.agentId, rejectionReason: 'Proof verification failed' };
        }
      } catch {
        return { valid: false, attestationDigest: digest, epoch: proof.computationEpoch,
          agentId: proof.agentId, rejectionReason: 'Proof verifier unavailable' };
      }
      // 清除或注销之后，旧验证即使成功也不能恢复被移除的epoch状态。
      if (this.pendingVerifications.get(agentKey) !== generation) {
        return { valid: false, attestationDigest: digest, epoch: proof.computationEpoch,
          agentId: proof.agentId, rejectionReason: 'Epoch cache reset during proof verification' };
      }
      // Verification may complete out of order; reject any completion whose epoch is not
      // strictly above the accepted epoch, including a concurrent same-epoch duplicate.
      const currentEpoch = this.knownEpochs.get(agentKey) ?? 0n;
      if (proof.computationEpoch <= currentEpoch) {
        return { valid: false, attestationDigest: digest, epoch: proof.computationEpoch,
          agentId: proof.agentId, rejectionReason: 'Epoch rollback or replay detected after verification' };
      }

      // Anchor monotonic sequence in cache
      this.knownEpochs.set(agentKey, proof.computationEpoch);

      return {
        valid: true,
        attestationDigest: digest,
        epoch: proof.computationEpoch,
        agentId: proof.agentId,
      };
    } finally {
      generation.active--;
      // 旧验证结束不能清理新一轮记录；验证全部结束后不保留身份或计数墓碑。
      if (generation.active === 0 && this.pendingVerifications.get(agentKey) === generation) {
        this.pendingVerifications.delete(agentKey);
      }
    }
  }

  /**
   * Generates public inputs vector formatted for EVM Snark verifier contract.
   * The proof is validated first so a malformed epoch cannot be silently
   * re-encoded as UTF-8 bytes in the uint256 slot.
   */
  public generateVerifierPublicInputs(proof: AgentExecutionProof): readonly [Hex, Hex, Hex, Hex] {
    const validated = this.parseProofOrThrowSafe(proof);
    return [
      validated.agentId,
      validated.stateHash,
      pad(toHex(validated.computationEpoch), { size: 32 }),
      validated.x402ReceiptHash,
    ];
  }

  public getNetworkConfig(): KiteNetworkConfig {
    return { ...this.config };
  }

  /** Number of agents currently tracked in the epoch cache. */
  public knownAgentCount(): number {
    return this.knownEpochs.size;
  }

  /** Highest accepted epoch registered for an agent, or null when untracked. */
  public lastAcceptedEpoch(agentId: Hex): bigint | null {
    assertAgentId(agentId);
    const epoch = this.knownEpochs.get(agentId.toLowerCase());
    return epoch === undefined ? null : epoch;
  }

  /**
   * Removes an agent from the epoch cache so its operator can retire or re-register it.
   * Returns true when the agent was tracked. Callers must re-attest from a fresh epoch,
   * since forgetting an agent reopens its replay window.
   * Pending verifications for this agent are invalidated even if no cached epoch exists.
   */
  public forgetAgent(agentId: Hex): boolean {
    assertAgentId(agentId);
    const key = agentId.toLowerCase();
    this.pendingVerifications.delete(key);
    return this.knownEpochs.delete(key);
  }

  /**
   * Returns a snapshot of the agent IDs currently tracked in the epoch cache.
   * IDs are lowercase in first-acceptance order; mutating the returned array
   * does not affect the relay.
   */
  public getKnownAgents(): Hex[] {
    return [...this.knownEpochs.keys()] as Hex[];
  }

  /** Drops every tracked agent and invalidates all pending local verification results. */
  public clearKnownEpochs(): void {
    this.pendingVerifications.clear();
    this.knownEpochs.clear();
  }
}
