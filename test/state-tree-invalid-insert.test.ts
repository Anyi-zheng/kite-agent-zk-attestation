import { describe, it, expect } from 'vitest';
import { type Hex, zeroHash } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const initial = ['11', '22', '33'].map(leaf);

describe('failed leaf insertion is atomic', () => {
  it('leaves count, root, leaves and paths unchanged when validation fails', () => {
    const tree = new AgentStateTree(initial);
    const root = tree.getRoot();
    const leaves = tree.getLeaves();
    const paths = initial.map((_, index) => tree.getInclusionPath(index));

    for (const bad of ['0x12', 'not-hex', '0x' + 'gg'.repeat(32)]) {
      expect(() => tree.insertActionLeaf(bad as Hex)).toThrow('32-byte');
      expect(tree.getLeafCount()).toBe(3);
      expect(tree.getRoot()).toBe(root);
      expect(tree.getLeaves()).toEqual(leaves);
      expect(initial.map((_, index) => tree.getInclusionPath(index))).toEqual(paths);
    }
  });

  it('still accepts a valid append after a rejected insertion and matches a rebuild', () => {
    const tree = new AgentStateTree(initial);
    tree.getRoot();
    expect(() => tree.insertActionLeaf('0x12' as Hex)).toThrow('32-byte');

    const next = leaf('44');
    tree.insertActionLeaf(next);
    const fresh = new AgentStateTree([...initial, next]);
    expect(tree.getRoot()).toBe(fresh.getRoot());
    expect(tree.getInclusionPath(3)).toEqual(fresh.getInclusionPath(3));
    expect(verifyInclusionPath(next, tree.getInclusionPath(3), tree.getRoot())).toBe(true);
  });

  it('keeps an empty tree empty after a rejected insertion', () => {
    const tree = new AgentStateTree();
    expect(() => tree.insertActionLeaf('0x12' as Hex)).toThrow('32-byte');

    expect(tree.getLeafCount()).toBe(0);
    expect(tree.getLeaves()).toEqual([]);
    expect(tree.getRoot()).toBe(zeroHash);
  });
});
