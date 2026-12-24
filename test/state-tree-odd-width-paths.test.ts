import { describe, it, expect } from 'vitest';
import { concatHex, keccak256, type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, type MerkleStep } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const hashLeaf = (digest: Hex): Hex => keccak256(concatHex(['0x00', digest]));
const hashPair = (left: Hex, right: Hex): Hex => keccak256(concatHex(['0x01', left, right]));

describe('odd-width state tree inclusion paths', () => {
  const [a, b, c] = ['11', '22', '33'].map(leaf);
  const ha = hashLeaf(a);
  const hb = hashLeaf(b);
  const hc = hashLeaf(c);
  const hab = hashPair(ha, hb);

  it('promotes the unpaired rightmost node without adding a sibling step', () => {
    const tree = new AgentStateTree([a, b, c]);
    const root = hashPair(hab, hc);

    expect(tree.getRoot()).toBe(root);
    expect(tree.getInclusionPath(0)).toEqual<MerkleStep[]>([
      { hash: hb, position: 'right' },
      { hash: hc, position: 'right' },
    ]);
    expect(tree.getInclusionPath(1)).toEqual<MerkleStep[]>([
      { hash: ha, position: 'left' },
      { hash: hc, position: 'right' },
    ]);
    expect(tree.getInclusionPath(2)).toEqual<MerkleStep[]>([
      { hash: hab, position: 'left' },
    ]);
    for (const [index, action] of [a, b, c].entries()) {
      expect(verifyInclusionPath(action, tree.getInclusionPath(index), root)).toBe(true);
    }
  });

  it('keeps the promoted step count across wider odd trees', () => {
    const leaves = ['11', '22', '33', '44', '55'].map(leaf);
    const hashed = leaves.map(hashLeaf);
    const p01 = hashPair(hashed[0], hashed[1]);
    const p23 = hashPair(hashed[2], hashed[3]);
    const p0123 = hashPair(p01, p23);
    const tree = new AgentStateTree(leaves);

    expect(tree.getRoot()).toBe(hashPair(p0123, hashed[4]));
    expect(tree.getInclusionPath(4)).toEqual<MerkleStep[]>([
      { hash: p0123, position: 'left' },
    ]);
    expect(verifyInclusionPath(leaves[4], tree.getInclusionPath(4), tree.getRoot())).toBe(true);
  });
});
