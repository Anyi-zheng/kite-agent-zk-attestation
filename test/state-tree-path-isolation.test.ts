import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/index.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const leaves = ['11', '22', '33', '44', '55'].map(leaf);

describe('AgentStateTree disclosure path isolation', () => {
  it('returns fresh path snapshots so caller edits cannot corrupt later disclosures', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const original = tree.getInclusionPath(0);
    const expected = original.map((step) => ({ ...step }));

    original[0]!.hash = leaf('ff');
    original[0]!.position = original[0]!.position === 'left' ? 'right' : 'left';
    original.push({ hash: leaf('ee'), position: 'right' });

    expect(tree.getRoot()).toBe(root);
    expect(tree.getInclusionPath(0)).toEqual(expected);
    expect(verifyInclusionPath(leaves[0], expected, root)).toBe(true);
    expect(verifyInclusionPath(leaves[0], tree.getInclusionPath(0), root)).toBe(true);
  });

  it('keeps paths captured before an append valid only for their original root', () => {
    const tree = new AgentStateTree(leaves.slice(0, 4));
    const earlierRoot = tree.getRoot();
    const earlierPath = tree.getInclusionPath(1);

    tree.insertActionLeaf(leaves[4]);
    const newRoot = tree.getRoot();
    const newPath = tree.getInclusionPath(1);

    expect(newRoot).not.toBe(earlierRoot);
    expect(newPath).not.toEqual(earlierPath);
    expect(verifyInclusionPath(leaves[1], earlierPath, earlierRoot)).toBe(true);
    expect(verifyInclusionPath(leaves[1], earlierPath, newRoot)).toBe(false);
    expect(verifyInclusionPath(leaves[1], newPath, newRoot)).toBe(true);
  });
});
