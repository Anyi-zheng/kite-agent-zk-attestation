import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const lower = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const upper = (digest: Hex): Hex => ('0x' + digest.slice(2).toUpperCase()) as Hex;
const mixed = (digest: Hex): Hex =>
  ('0x' + digest.slice(2).split('').map((char, index) => (index % 2 === 0 ? char.toUpperCase() : char)).join('')) as Hex;

describe('AgentStateTree leaf casing preservation', () => {
  it('stores and returns each original action digest with its supplied casing', () => {
    const leaves = [upper(lower('11')), lower('22'), mixed(lower('33'))];
    const tree = new AgentStateTree(leaves);

    expect(tree.getLeaves()).toEqual(leaves);
    leaves.forEach((leaf, index) => expect(tree.getLeaf(index)).toBe(leaf));
  });

  it('keeps original casing after appending while hashing case-insensitively', () => {
    const leaves = [upper(lower('11')), lower('22'), mixed(lower('33'))];
    const tree = new AgentStateTree(leaves.slice(0, 2));
    tree.getRoot();
    tree.insertActionLeaf(leaves[2]);

    expect(tree.getLeaves()).toEqual(leaves);
    const lowerTree = new AgentStateTree(leaves.map(leaf => leaf.toLowerCase() as Hex));
    expect(tree.getRoot()).toBe(lowerTree.getRoot());
    for (let index = 0; index < leaves.length; index++) {
      expect(tree.getInclusionPath(index)).toEqual(lowerTree.getInclusionPath(index));
      expect(verifyInclusionPath(tree.getLeaf(index), tree.getInclusionPath(index), tree.getRoot())).toBe(true);
    }
  });
});
