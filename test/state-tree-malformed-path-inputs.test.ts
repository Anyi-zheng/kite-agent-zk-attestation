import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leaves = ['11', '22', '33'].map((byte) => ('0x' + byte.repeat(32)) as Hex);

describe('state-tree disclosure input type validation', () => {
  const tree = new AgentStateTree(leaves);
  const root = tree.getRoot();
  const path = tree.getInclusionPath(0);

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['string', 'path'],
    ['number', 0],
    ['plain object', { length: path.length, 0: path[0] }],
    ['Set', new Set(path)],
    ['Map', new Map()],
  ])('verifyInclusionPath returns false for a non-array path (%s)', (_label, badPath) => {
    expect(verifyInclusionPath(leaves[0], badPath as never, root)).toBe(false);
  });

  it.each([null, undefined, 1, {}, [], '0x', 'not-hex', '0x' + '11'.repeat(31)])(
    'verifyInclusionPath returns false for an untrusted action or root value %j',
    (bad) => {
      expect(verifyInclusionPath(bad as never, path, root)).toBe(false);
      expect(verifyInclusionPath(leaves[0], path, bad as never)).toBe(false);
    }
  );

  it('verifyInclusionPathAtIndex validates the path, action and root before indexing', () => {
    expect(verifyInclusionPathAtIndex(leaves[0], null as never, root, 0, 3)).toBe(false);
    expect(verifyInclusionPathAtIndex(leaves[0], 'path' as never, root, 0, 3)).toBe(false);
    expect(verifyInclusionPathAtIndex(null as never, path, root, 0, 3)).toBe(false);
    expect(verifyInclusionPathAtIndex(leaves[0], path, null as never, 0, 3)).toBe(false);
  });
});
