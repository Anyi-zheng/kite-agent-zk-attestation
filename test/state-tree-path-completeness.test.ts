import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, type MerkleStep } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

describe('inclusion path completeness', () => {
  it('rejects any extra sibling step on a singleton tree', () => {
    const only = leaf('11');
    const tree = new AgentStateTree([only]);
    const root = tree.getRoot();

    expect(verifyInclusionPath(only, [], root)).toBe(true);
    expect(verifyInclusionPath(only, [{ hash: leaf('aa'), position: 'left' }], root)).toBe(false);
    expect(verifyInclusionPath(only, [{ hash: leaf('aa'), position: 'right' }], root)).toBe(false);
  });

  it('rejects paths that stop before reaching the root', () => {
    const leaves = ['11', '22', '33', '44'].map(leaf);
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();

    for (let index = 0; index < leaves.length; index++) {
      const path = tree.getInclusionPath(index);
      expect(path.length).toBeGreaterThan(0);
      expect(verifyInclusionPath(leaves[index], path.slice(0, -1), root)).toBe(false);
      expect(verifyInclusionPath(leaves[index], [], root)).toBe(false);
    }
  });

  it('rejects appending a trailing sibling step to a complete path', () => {
    const leaves = ['11', '22', '33', '44'].map(leaf);
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();

    for (let index = 0; index < leaves.length; index++) {
      const path = tree.getInclusionPath(index);
      expect(verifyInclusionPath(leaves[index], [...path, { hash: leaf('bb'), position: 'left' }], root)).toBe(false);
      expect(verifyInclusionPath(leaves[index], [...path, { hash: leaf('bb'), position: 'right' }], root)).toBe(false);
    }
  });

  it('rejects fabricated steps for promoted leaves in odd-width trees', () => {
    const leaves = ['11', '22', '33'].map(leaf);
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const promotedPath = tree.getInclusionPath(2);

    // The promoted leaf has no leaf-level sibling step; it is only paired above.
    expect(promotedPath).toHaveLength(1);
    expect(verifyInclusionPath(leaves[2], promotedPath, root)).toBe(true);
    expect(verifyInclusionPath(leaves[2], [{ hash: leaf('dd'), position: 'right' }, ...promotedPath], root)).toBe(false);
    expect(verifyInclusionPath(leaves[2], [{ hash: leaf('dd'), position: 'left' }, ...promotedPath], root)).toBe(false);
  });

  it('rejects a missing or side-flipped step at every level across widths 2..9', () => {
    for (let count = 2; count <= 9; count++) {
      const leaves = Array.from({ length: count }, (_, index) =>
        leaf((0x10 + index).toString(16).padStart(2, '0')));
      const tree = new AgentStateTree(leaves);
      const root = tree.getRoot();

      for (let index = 0; index < leaves.length; index++) {
        const path = tree.getInclusionPath(index);
        expect(verifyInclusionPath(leaves[index], path, root)).toBe(true);
        for (let stepIndex = 0; stepIndex < path.length; stepIndex++) {
          expect(verifyInclusionPath(
            leaves[index],
            path.filter((_, position) => position !== stepIndex),
            root
          )).toBe(false);
          const flipped: MerkleStep[] = path.map((step, position) => position === stepIndex
            ? { hash: step.hash, position: step.position === 'left' ? 'right' : 'left' }
            : { hash: step.hash, position: step.position });
          expect(verifyInclusionPath(leaves[index], flipped, root)).toBe(false);
        }
      }
    }
  });
});
