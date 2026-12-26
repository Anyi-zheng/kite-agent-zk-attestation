import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const leaves = ['11', '22', '33', '44'].map(leaf);

describe('verifyInclusionPathAtIndex path depth bounds', () => {
  const tree = new AgentStateTree(leaves);
  const root = tree.getRoot();

  it('still verifies a normal indexed disclosure', () => {
    expect(verifyInclusionPathAtIndex(leaves[0], tree.getInclusionPath(0), root, 0, leaves.length)).toBe(true);
    expect(verifyInclusionPathAtIndex(leaves[1], tree.getInclusionPath(0), root, 0, leaves.length)).toBe(false);
  });

  it('rejects an oversized path before reading any step', () => {
    const oversized = Array.from({ length: 257 }, () => tree.getInclusionPath(0)[0]);
    let read = false;
    Object.defineProperty(oversized, 0, {
      enumerable: true,
      get() {
        read = true;
        return tree.getInclusionPath(0)[0];
      },
    });

    expect(verifyInclusionPathAtIndex(leaves[0], oversized, root, 0, leaves.length)).toBe(false);
    expect(read).toBe(false);
  });

  it('still reads a path at the maximum supported Merkle depth', () => {
    const step: MerkleStep = { hash: leaf('ff'), position: 'right' };
    const maximum = Array.from({ length: 256 }, () => step);
    let read = false;
    Object.defineProperty(maximum, 0, {
      enumerable: true,
      get() {
        read = true;
        return step;
      },
    });

    expect(verifyInclusionPathAtIndex(leaves[0], maximum, root, 0, leaves.length)).toBe(false);
    expect(read).toBe(true);
  });

  it('uses the snapshotted disclosure length when a step getter mutates the path', () => {
    const path = [...tree.getInclusionPath(0)];
    let reads = 0;
    Object.defineProperty(path, 0, {
      enumerable: true,
      get() {
        reads++;
        path.push({ hash: leaf('ff'), position: 'right' });
        return tree.getInclusionPath(0)[0];
      },
    });

    expect(verifyInclusionPathAtIndex(leaves[0], path, root, 0, leaves.length)).toBe(true);
    expect(reads).toBe(1);
  });
});
