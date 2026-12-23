import { describe, expect, it } from 'vitest';
import { concatHex, keccak256, type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, verifyInclusionPathAtIndex } from '../src/index.js';

const actions = Array.from({ length: 9 }, (_, i) => ('0x' + i.toString(16).padStart(64, '0')) as Hex);

describe('verifyInclusionPathAtIndex', () => {
  it('checks the claimed index against each path as the tree grows', () => {
    const tree = new AgentStateTree();
    for (const action of actions) {
      tree.insertActionLeaf(action);
      const root = tree.getRoot();
      const size = tree.getLeafCount();
      for (let i = 0; i < size; i++) {
        const path = tree.getInclusionPath(i);
        for (let claim = 0; claim < size; claim++) {
          expect(verifyInclusionPathAtIndex(actions[i], path, root, claim, size)).toBe(claim === i);
        }
      }
    }
  });

  it('distinguishes paths for identical actions at different positions', () => {
    const tree = new AgentStateTree([actions[0], actions[0]]);
    const root = tree.getRoot();
    const first = tree.getInclusionPath(0);
    expect(verifyInclusionPath(actions[0], first, root)).toBe(true);
    expect(verifyInclusionPathAtIndex(actions[0], first, root, 1, 2)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[0], tree.getInclusionPath(1), root, 1, 2)).toBe(true);
  });

  it('consumes no siblings on promotions and requires an exact path', () => {
    const tree = new AgentStateTree(actions.slice(0, 5));
    const root = tree.getRoot();
    const path = tree.getInclusionPath(4);
    expect(path.map(step => step.position)).toEqual(['left']);
    expect(verifyInclusionPathAtIndex(actions[4], path, root, 4, 5)).toBe(true);
    expect(verifyInclusionPathAtIndex(actions[4], path, root, 4, 6)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[4], [], root, 4, 5)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[4], [...path, ...path], root, 4, 5)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[3], path, root, 4, 5)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[4], path, actions[0], 4, 5)).toBe(false);
  });

  it('checks an external disclosure beyond 32-bit indices without building the tree', () => {
    // The first 2^32 actions are identical, so each level has one distinct hash.
    let left = keccak256(concatHex(['0x00', actions[0]]));
    for (let level = 0; level < 32; level++) {
      left = keccak256(concatHex(['0x01', left, left]));
    }
    const last = keccak256(concatHex(['0x00', actions[1]]));
    const root = keccak256(concatHex(['0x01', left, last]));
    const path = [{ hash: left, position: 'left' }] as const;
    const index = 2 ** 32;
    expect(verifyInclusionPathAtIndex(actions[1], path, root, index, index + 1)).toBe(true);
    expect(verifyInclusionPathAtIndex(actions[1], path, root, 0, index + 1)).toBe(false);
  });

  it('rejects malformed paths and invalid indices or sizes without throwing', () => {
    const tree = new AgentStateTree([actions[0]]);
    const root = tree.getRoot();
    for (const invalid of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(verifyInclusionPathAtIndex(actions[0], [], root, invalid, 1)).toBe(false);
      expect(verifyInclusionPathAtIndex(actions[0], [], root, 0, invalid)).toBe(false);
    }
    expect(verifyInclusionPathAtIndex(actions[0], [], root, 0, 0)).toBe(false);
    expect(verifyInclusionPathAtIndex(actions[0], [], root, 1, 1)).toBe(false);
    for (const raw of ['null', '[null]', '[{"position":"right","hash":"0x12"}]']) {
      expect(verifyInclusionPathAtIndex(actions[0], JSON.parse(raw), root, 0, 2)).toBe(false);
    }
  });

  it('normalizes hex casing for the action, sibling hashes, root and claimed index', () => {
    const upper = (digest: Hex): Hex => ('0x' + digest.slice(2).toUpperCase()) as Hex;
    const leaves = ['11', '22', '33', '44'].map((byte) => ('0x' + byte.repeat(32)) as Hex);
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(1).map((step) => ({ ...step, hash: upper(step.hash) }));

    expect(verifyInclusionPathAtIndex(upper(leaves[1]), path, upper(root), 1, leaves.length)).toBe(true);
    expect(verifyInclusionPathAtIndex(upper(leaves[1]), path, upper(root), 2, leaves.length)).toBe(false);
    expect(verifyInclusionPathAtIndex(upper(leaves[2]), path, upper(root), 1, leaves.length)).toBe(false);
    expect(verifyInclusionPathAtIndex(upper(leaves[1]), path, upper(leaves[0]), 1, leaves.length)).toBe(false);
  });
});
