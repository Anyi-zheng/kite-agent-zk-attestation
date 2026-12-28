import { type Hex, concatHex, keccak256 } from 'viem';

export interface MerkleStep {
  hash: Hex;
  position: 'left' | 'right';
}

// A bytes32-tagged Merkle tree can have at most 256 levels, so one inclusion
// path can never have more than 256 steps.
const MAX_MERKLE_DEPTH = 256;

function isDigest(value: unknown): value is Hex {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);
}

function hashLeaf(leaf: Hex): Hex {
  return keccak256(concatHex(['0x00', leaf]));
}

function hashPair(left: Hex, right: Hex): Hex {
  return keccak256(concatHex(['0x01', left, right]));
}

/** Check a disclosed action against an independently trusted Kite state root. */
export function verifyInclusionPath(action: Hex, path: readonly MerkleStep[], root: Hex): boolean {
  if (!isDigest(action) || !isDigest(root) || !Array.isArray(path)) return false;
  // Reject an oversized untrusted path before hashing any of its steps.
  if (path.length > MAX_MERKLE_DEPTH) return false;

  let node = hashLeaf(action);
  for (const step of path) {
    // Snapshot each field once so accessor-backed steps cannot change after validation.
    const hash = step?.hash;
    const position = step?.position;
    if (!isDigest(hash)) return false;
    if (position === 'left') node = hashPair(hash, node);
    else if (position === 'right') node = hashPair(node, hash);
    else return false;
  }
  return node === root.toLowerCase();
}

/** Check an action at a zero-based index using a trusted root and leaf count. */
export function verifyInclusionPathAtIndex(
  action: Hex,
  path: readonly MerkleStep[],
  root: Hex,
  index: number,
  leafCount: number
): boolean {
  if (!Array.isArray(path) || !Number.isSafeInteger(leafCount) || leafCount < 1 ||
      !Number.isSafeInteger(index) || index < 0 || index >= leafCount) return false;
  // Snapshot the disclosure length before reading any step: reject paths deeper
  // than a bytes32 tree can be, and keep later side effects from changing the
  // expected path length used for the exactness check.
  const pathLength = path.length;
  if (pathLength > MAX_MERKLE_DEPTH) return false;

  // Only real siblings consume steps. A final unpaired node advances unchanged.
  const checked: MerkleStep[] = [];
  for (let width = leafCount; width > 1; width = Math.ceil(width / 2)) {
    const isRight = index % 2 === 1;
    if (isRight || index + 1 < width) {
      const position = isRight ? 'left' : 'right';
      const step = path[checked.length];
      if (step?.position !== position) return false;
      checked.push({ position, hash: step.hash });
    }
    index = Math.floor(index / 2);
  }
  return checked.length === pathLength && verifyInclusionPath(action, checked, root);
}

/**
 * Utility for aggregating agent execution actions into a Merkle digest.
 * Duplicate action digests remain independent leaves at their insertion
 * positions, so multiplicity is committed and each occurrence has its own path.
 */
export class AgentStateTree {
  private leaves: Hex[] = [];
  private levels?: Hex[][];

  constructor(initialLeaves: readonly Hex[] = []) {
    if (!Array.isArray(initialLeaves)) {
      throw new TypeError('initialLeaves must be an array of 32-byte action digests');
    }
    const leaves: Hex[] = [];
    // 每个位置只读取一次并立即校验，再保存同一值；既不跳过稀疏槽位，也不重读 getter。
    for (const leaf of initialLeaves) {
      this.validateLeaf(leaf);
      leaves.push(leaf);
    }
    this.leaves = leaves;
  }

  public insertActionLeaf(actionHash: Hex): void {
    this.validateLeaf(actionHash);
    this.leaves.push(actionHash);
    if (!this.levels) return;

    // An append can only change the rightmost node of each existing level.
    let level = this.levels[0];
    level.push(hashLeaf(actionHash));
    for (let depth = 1; level.length > 1; depth++) {
      const last = level.length - 1;
      const parent = last % 2 === 0 ? level[last] : hashPair(level[last - 1], level[last]);
      const parents = this.levels[depth] ??= [];
      parents[Math.floor(last / 2)] = parent;
      level = parents;
    }
  }

  public getLeafCount(): number {
    return this.leaves.length;
  }

  /** Original action digest at an insertion index. */
  public getLeaf(index: number): Hex {
    this.assertLeafIndex(index);
    return this.leaves[index];
  }

  /**
   * Returns a snapshot copy of the currently committed action leaves in insertion order.
   * Callers can mutate the returned array without affecting the tree.
   */
  public getLeaves(): readonly Hex[] {
    return [...this.leaves];
  }

  public getRoot(): Hex {
    if (this.leaves.length === 0) {
      return ('0x' + '0'.repeat(64)) as Hex;
    }
    const levels = this.getLevels();
    return levels[levels.length - 1][0];
  }

  /** Sibling hashes ordered from the leaf toward the root. */
  public getInclusionPath(index: number): MerkleStep[] {
    this.assertLeafIndex(index);
    const steps: MerkleStep[] = [];
    for (const level of this.getLevels()) {
      const isRight = index % 2 === 1;
      const sibling = isRight ? index - 1 : index + 1;
      if (sibling < level.length) {
        steps.push({ hash: level[sibling], position: isRight ? 'left' : 'right' });
      }
      index = Math.floor(index / 2);
    }
    return steps;
  }

  private assertLeafIndex(index: number): void {
    if (!Number.isSafeInteger(index) || index < 0 || index >= this.leaves.length) {
      throw new RangeError('Leaf index outside the state tree');
    }
  }

  private getLevels(): Hex[][] {
    if (this.levels) return this.levels;
    let currentLevel = this.leaves.map(hashLeaf);
    const levels = [currentLevel];
    while (currentLevel.length > 1) {
      const nextLevel: Hex[] = [];
      for (let i = 0; i < currentLevel.length; i += 2) {
        if (i + 1 < currentLevel.length) {
          nextLevel.push(hashPair(currentLevel[i], currentLevel[i + 1]));
        } else {
          nextLevel.push(currentLevel[i]);
        }
      }
      levels.push(nextLevel);
      currentLevel = nextLevel;
    }

    this.levels = levels;
    return levels;
  }

  private validateLeaf(leaf: Hex): void {
    if (!isDigest(leaf)) {
      throw new Error('Action leaves must be 32-byte hex digests');
    }
  }
}
