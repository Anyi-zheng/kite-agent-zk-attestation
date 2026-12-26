import { describe, it, expect } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const upperOf = (digest: Hex): Hex => ('0x' + digest.slice(2).toUpperCase()) as Hex;
const leaves = ['11', '22', '33'].map(leaf);

describe('state tree hex-case normalization', () => {
  it('treats uppercase leaf digests as the same bytes', () => {
    const mixed = [upperOf(leaves[0]), leaves[1], upperOf(leaves[2])];
    expect(new AgentStateTree(mixed).getRoot()).toBe(new AgentStateTree(leaves).getRoot());
    expect(new AgentStateTree(mixed.slice(0, 2)).getInclusionPath(0))
      .toEqual(new AgentStateTree(leaves.slice(0, 2)).getInclusionPath(0));
  });

  it('verifies an uppercase action, path hashes and root', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const upperPath = tree.getInclusionPath(0).map(step => ({ ...step, hash: upperOf(step.hash) }));

    expect(verifyInclusionPath(upperOf(leaves[0]), upperPath, upperOf(root))).toBe(true);
  });

  it('appends an uppercase leaf without changing the lowercase root', () => {
    const tree = new AgentStateTree(leaves.slice(0, 2));
    tree.getRoot();
    tree.insertActionLeaf(upperOf(leaves[2]));

    expect(tree.getRoot()).toBe(new AgentStateTree(leaves).getRoot());
  });

  it('verifies an uppercase disclosure at the claimed index', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const upperPath = tree.getInclusionPath(1).map(step => ({ ...step, hash: upperOf(step.hash) }));

    expect(verifyInclusionPathAtIndex(upperOf(leaves[1]), upperPath, upperOf(root), 1, leaves.length))
      .toBe(true);
    expect(verifyInclusionPathAtIndex(upperOf(leaves[1]), upperPath, upperOf(root), 0, leaves.length))
      .toBe(false);
  });
});
