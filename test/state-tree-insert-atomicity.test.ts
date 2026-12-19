import { describe, expect, it } from 'vitest';
import { type Hex, zeroHash } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;

describe('AgentStateTree failed insertion atomicity', () => {
  it('leaves an empty tree untouched when insertActionLeaf rejects a malformed leaf', () => {
    const tree = new AgentStateTree();
    for (const bad of ['0x12', 'not-hex', ('0x' + 'gg'.repeat(32)) as Hex, undefined, null, 42]) {
      expect(() => tree.insertActionLeaf(bad as never)).toThrow('32-byte');
      expect(tree.getLeafCount()).toBe(0);
      expect(tree.getRoot()).toBe(zeroHash);
      expect(() => tree.getInclusionPath(0)).toThrow(RangeError);
    }
  });

  it('preserves leaves, root and cached paths when an insert is rejected after cache warm-up', () => {
    const leaves = [leaf('11'), leaf('22'), leaf('33')];
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const paths = leaves.map((_, index) => tree.getInclusionPath(index));

    for (const bad of ['0x1234', 'nope', ('0x' + 'gg'.repeat(32)) as Hex, undefined]) {
      expect(() => tree.insertActionLeaf(bad as never)).toThrow('32-byte');
      expect(tree.getLeaves()).toEqual(leaves);
      expect(tree.getLeafCount()).toBe(3);
      expect(tree.getRoot()).toBe(root);
      expect(leaves.map((_, index) => tree.getInclusionPath(index))).toEqual(paths);
      for (let index = 0; index < leaves.length; index++) {
        expect(verifyInclusionPath(leaves[index], tree.getInclusionPath(index), root)).toBe(true);
      }
    }
  });

  it('keeps the incremental cache consistent for a valid append after a rejected insert', () => {
    const tree = new AgentStateTree([leaf('11'), leaf('22'), leaf('33')]);
    tree.getRoot();

    expect(() => tree.insertActionLeaf('0x12' as Hex)).toThrow('32-byte');
    tree.insertActionLeaf(leaf('44'));

    const rebuilt = new AgentStateTree([leaf('11'), leaf('22'), leaf('33'), leaf('44')]);
    expect(tree.getRoot()).toBe(rebuilt.getRoot());
    for (let index = 0; index < 4; index++) {
      expect(tree.getInclusionPath(index)).toEqual(rebuilt.getInclusionPath(index));
    }
  });
});
