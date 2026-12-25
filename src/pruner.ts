import { type Hex } from 'viem';

export interface PruningFilter {
  /**
   * Maximum age in milliseconds before an entry is pruned. When omitted or
   * undefined, the daemon's defaultMaxAgeMs is used. An explicit null is an
   * invalid age.
   */
  maxAgeMs?: number;
  retentionEpochThreshold?: bigint;
  /**
   * Optional whitelist of agent IDs to selectively prune or retain.
   */
  targetAgentIds?: readonly Hex[];
}

export interface EpochArchiveEntry {
  agentId: Hex;
  epoch: bigint;
  anchoredTimestamp: number;
  attestationDigest: Hex;
}

export interface PruningReport {
  scannedCount: number;
  prunedCount: number;
  retainedCount: number;
  prunedEpochs: Array<{ agentId: Hex; epoch: bigint }>;
}

const MAX_UINT256 = 2n ** 256n - 1n;

function assertMaxAgeMs(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative finite number`);
  }
}

function isWholeByteHex(value: unknown): value is string {
  return typeof value === 'string' && /^0x(?:[0-9a-fA-F]{2})+$/.test(value);
}

function assertPruningFilter(filter: unknown): asserts filter is PruningFilter {
  if (typeof filter !== 'object' || filter === null || Array.isArray(filter)) {
    throw new TypeError('filter must be an object');
  }
}

function assertHexString(value: unknown, field: string): void {
  if (!isWholeByteHex(value)) {
    throw new TypeError(`${field} must be a hex string (0x...)`);
  }
}

function assertEntry(entry: EpochArchiveEntry): void {
  if (typeof entry !== 'object' || entry === null) {
    throw new TypeError('entry must be an object');
  }
  assertHexString(entry.agentId, 'agentId');
  assertHexString(entry.attestationDigest, 'attestationDigest');
  if (typeof entry.epoch !== 'bigint' || entry.epoch < 1n || entry.epoch > MAX_UINT256) {
    throw new RangeError('epoch must be a positive bigint between 1 and 2^256 - 1');
  }
}

function snapshotPruningFilter(filter: PruningFilter): PruningFilter {
  return {
    maxAgeMs: filter.maxAgeMs,
    retentionEpochThreshold: filter.retentionEpochThreshold,
    targetAgentIds: filter.targetAgentIds,
  };
}

/**
 * AttestationPrunerDaemon
 * Manages cache lifecycle and purges expired epoch attestation proofs from local hot storage
 */
export class AttestationPrunerDaemon {
  private archive: EpochArchiveEntry[] = [];
  private defaultMaxAgeMs: number;
  private maxRetainedCapacity?: number;

  /**
   * @param defaultMaxAgeMs Age threshold used when a filter omits maxAgeMs (default 86_400_000).
   * @param maxRetainedCapacity Optional upper bound on retained entries; oldest timestamps are evicted on ingestion.
   */
  constructor(defaultMaxAgeMs: number = 86_400_000, maxRetainedCapacity?: number) {
    assertMaxAgeMs(defaultMaxAgeMs, 'defaultMaxAgeMs');
    this.defaultMaxAgeMs = defaultMaxAgeMs;
    if (maxRetainedCapacity !== undefined
      && (!Number.isSafeInteger(maxRetainedCapacity) || maxRetainedCapacity <= 0)) {
      throw new RangeError('maxRetainedCapacity must be a positive safe integer');
    }
    this.maxRetainedCapacity = maxRetainedCapacity;
  }

  public recordAttestation(entry: Readonly<EpochArchiveEntry>): void {
    if (typeof entry !== 'object' || entry === null) {
      throw new TypeError('entry must be an object');
    }
    // 接口字段可能来自 getter；校验和归档必须使用同一次读取，不能在复制时丢失或改变。
    // Read each field once so validation and storage cannot observe different values
    // from accessor properties or caller mutations.
    const snapshot: EpochArchiveEntry = {
      agentId: entry.agentId,
      epoch: entry.epoch,
      anchoredTimestamp: entry.anchoredTimestamp,
      attestationDigest: entry.attestationDigest,
    };
    assertEntry(snapshot);
    if (!Number.isFinite(snapshot.anchoredTimestamp) || snapshot.anchoredTimestamp <= 0) {
      throw new RangeError('anchoredTimestamp must be a positive finite number');
    }
    this.archive.push(snapshot);

    // Enforce high-watermark capacity if set
    if (this.maxRetainedCapacity !== undefined && this.archive.length > this.maxRetainedCapacity) {
      while (this.archive.length > this.maxRetainedCapacity) {
        // Epochs are only ordered within one agent, so they cannot determine
        // which record is oldest across the whole archive. On timestamp ties,
        // retaining the first index preserves FIFO insertion order.
        let oldestIndex = 0;
        for (let i = 1; i < this.archive.length; i++) {
          if (this.archive[i].anchoredTimestamp < this.archive[oldestIndex].anchoredTimestamp) {
            oldestIndex = i;
          }
        }
        this.archive.splice(oldestIndex, 1);
      }
    }
  }

  public getRecordCount(): number {
    return this.archive.length;
  }

  public getRecords(): readonly EpochArchiveEntry[] {
    return this.archive.map((entry) => ({ ...entry }));
  }

  public getRecordsByAgent(agentId: Hex): readonly EpochArchiveEntry[] {
    assertHexString(agentId, 'agentId');
    const target = agentId.toLowerCase();
    return this.archive
      .filter((entry) => entry.agentId.toLowerCase() === target)
      .map((entry) => ({ ...entry }));
  }

  /**
   * Lists the distinct agentIds currently present in the archive, lowercased and sorted.
   * Useful for operators to discover which agents are tracked before running selective pruning.
   */
  public getTrackedAgents(): Hex[] {
    const agents = new Set<string>();
    for (const entry of this.archive) {
      agents.add(entry.agentId.toLowerCase());
    }
    return [...agents].sort() as Hex[];
  }

  /**
   * Runs GC cycle based on age, epoch boundaries, and optional agent filters
   */
  public prune(filter: Readonly<PruningFilter> = {}): PruningReport {
    assertPruningFilter(filter);
    const retained: EpochArchiveEntry[] = [];
    const report = this.scanArchive(filter, retained);
    this.archive = retained;
    return report;
  }

  /** Report what prune would remove from the current archive at the current time. */
  public previewPrune(filter: Readonly<PruningFilter> = {}): PruningReport {
    assertPruningFilter(filter);
    return this.scanArchive(filter);
  }

  private scanArchive(filter: Readonly<PruningFilter>, retained?: EpochArchiveEntry[]): PruningReport {
    // Read filter getters once so the validated target list is the one used for pruning.
    filter = snapshotPruningFilter(filter);
    const maxAgeMs = filter.maxAgeMs === undefined ? this.defaultMaxAgeMs : filter.maxAgeMs;
    assertMaxAgeMs(maxAgeMs, 'maxAgeMs');
    const now = Date.now();
    const thresholdEpoch = filter.retentionEpochThreshold;
    if (
      thresholdEpoch !== undefined &&
      (typeof thresholdEpoch !== 'bigint' || thresholdEpoch < 0n || thresholdEpoch > MAX_UINT256)
    ) {
      throw new RangeError('retentionEpochThreshold must be a non-negative bigint up to 2^256 - 1');
    }
    // Snapshot the whitelist entries once so validation and pruning read the same values.
    filter = {
      maxAgeMs,
      retentionEpochThreshold: thresholdEpoch,
      targetAgentIds: snapshotTargetAgentIds(filter.targetAgentIds),
    };
    if (filter.targetAgentIds !== undefined) {
      // An empty string is iterable and falsy: it would pass the entry check below and
      // then drop the whitelist, widening the prune to every agent.
      if (!Array.isArray(filter.targetAgentIds)) {
        throw new TypeError('targetAgentIds must be an array of hex strings');
      }
      for (const id of filter.targetAgentIds) {
        if (!isWholeByteHex(id)) {
          throw new Error('targetAgentIds entries must be hex strings');
        }
      }
    }
    const targetAgents = filter.targetAgentIds
      ? new Set(filter.targetAgentIds.map(id => id.toLowerCase()))
      : undefined;

    const prunedEpochs: PruningReport['prunedEpochs'] = [];

    for (const item of this.archive) {
      const matchesAgent = !targetAgents || targetAgents.has(item.agentId.toLowerCase());
      if (matchesAgent) {
        const isExpiredByAge = now - item.anchoredTimestamp > maxAgeMs;
        const isExpiredByEpoch = thresholdEpoch !== undefined && item.epoch < thresholdEpoch;

        if (isExpiredByAge || isExpiredByEpoch) {
          prunedEpochs.push({ agentId: item.agentId, epoch: item.epoch });
          continue;
        }
      }
      retained?.push(item);
    }

    return {
      scannedCount: this.archive.length,
      prunedCount: prunedEpochs.length,
      retainedCount: this.archive.length - prunedEpochs.length,
      prunedEpochs,
    };
  }
}

function snapshotTargetAgentIds(targetAgentIds: readonly Hex[] | undefined): Hex[] | undefined {
  if (targetAgentIds === undefined) return undefined;
  if (!Array.isArray(targetAgentIds)) {
    throw new TypeError('targetAgentIds must be an array of hex strings');
  }
  // Read the length and each entry once so validation and pruning see the same values.
  const length = targetAgentIds.length;
  const snapshot = new Array<Hex>(length);
  for (let i = 0; i < length; i++) {
    snapshot[i] = targetAgentIds[i];
  }
  return snapshot;
}
