import { describe, expect, it } from 'vitest';
import { concatHex, keccak256, zeroHash, type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const digest = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const a = digest('11');
const b = digest('22');
const c = digest('33');

describe('state tree boundary disclosures', () => {
  it('keeps the empty-tree sentinel out of membership checks', () => {
    const tree = new AgentStateTree();
    expect(tree.getRoot()).toBe(zeroHash);
    expect(() => tree.getInclusionPath(0)).toThrow(RangeError);
    expect(verifyInclusionPath(a, [], zeroHash)).toBe(false);
    // 即使伪造一步包含路径，也不能把零哨兵当作可验证的成员根。
    expect(verifyInclusionPath(a, [{ hash: zeroHash, position: 'right' }], zeroHash)).toBe(false);
  });

  it('requires a fresh path after appending actions changes the root', () => {
    const tree = new AgentStateTree([a, b]);
    const oldRoot = tree.getRoot();
    const oldPathForA = tree.getInclusionPath(0);
    expect(verifyInclusionPath(a, oldPathForA, oldRoot)).toBe(true);

    tree.insertActionLeaf(c);
    const newRoot = tree.getRoot();
    expect(newRoot).not.toBe(oldRoot);
    expect(verifyInclusionPath(a, oldPathForA, newRoot)).toBe(false);

    const expectedRoot = keccak256(
      concatHex([
        '0x01',
        keccak256(concatHex(['0x01', keccak256(concatHex(['0x00', a])), keccak256(concatHex(['0x00', b]))])),
        keccak256(concatHex(['0x00', c])),
      ])
    );
    expect(newRoot).toBe(expectedRoot);
    for (const [index, leaf] of [a, b, c].entries()) {
      expect(verifyInclusionPath(leaf, tree.getInclusionPath(index), newRoot)).toBe(true);
    }
  });
});
