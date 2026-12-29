import { describe, expect, it } from 'vitest';
import { concatHex, keccak256, type Hex } from 'viem';
import { verifyInclusionPath, verifyInclusionPathAtIndex } from '../src/index.js';

const action = ('0x' + '11'.repeat(32)) as Hex;

function hashLeaf(leaf: Hex): Hex {
  return keccak256(concatHex(['0x00', leaf]));
}

function hashPair(left: Hex, right: Hex): Hex {
  return keccak256(concatHex(['0x01', left, right]));
}

describe('verifyInclusionPathAtIndex maximum safe leaf count', () => {
  it('verifies an external disclosure without materializing a tree of 2^53 - 1 leaves', () => {
    const leafCount = Number.MAX_SAFE_INTEGER;
    const leafHash = hashLeaf(action);

    // h[k] is the hash of a full subtree with 2^k identical leaves.
    const h: Hex[] = [leafHash];
    for (let k = 1; k <= 52; k++) {
      h.push(hashPair(h[k - 1], h[k - 1]));
    }
    // The rightmost sibling at the last level covers the remaining 2^52 - 1 leaves.
    let rightEdge = leafHash;
    for (let m = 2; m <= 52; m++) {
      rightEdge = hashPair(h[m - 1], rightEdge);
    }

    const path = [
      ...h.slice(0, 52).map(hash => ({ hash, position: 'right' as const })),
      { hash: rightEdge, position: 'right' as const },
    ];
    const root = hashPair(h[52], rightEdge);

    expect(path).toHaveLength(53);
    expect(verifyInclusionPath(action, path, root)).toBe(true);
    expect(verifyInclusionPathAtIndex(action, path, root, 0, leafCount)).toBe(true);
  });

  it('rejects out-of-range indices, unsafe counts, and paths of the wrong length at the boundary', () => {
    const leafCount = Number.MAX_SAFE_INTEGER;
    const leafHash = hashLeaf(action);
    const h: Hex[] = [leafHash];
    for (let k = 1; k <= 52; k++) h.push(hashPair(h[k - 1], h[k - 1]));
    let rightEdge = leafHash;
    for (let m = 2; m <= 52; m++) rightEdge = hashPair(h[m - 1], rightEdge);
    const path = [
      ...h.slice(0, 52).map(hash => ({ hash, position: 'right' as const })),
      { hash: rightEdge, position: 'right' as const },
    ];
    const root = hashPair(h[52], rightEdge);

    expect(verifyInclusionPathAtIndex(action, path, root, 1, leafCount)).toBe(false);
    expect(verifyInclusionPathAtIndex(action, path, root, leafCount, leafCount)).toBe(false);
    expect(verifyInclusionPathAtIndex(action, path, root, 0, leafCount + 1)).toBe(false);
    expect(verifyInclusionPathAtIndex(action, path, root, 0, 0)).toBe(false);
    expect(verifyInclusionPathAtIndex(action, path.slice(0, 52), root, 0, leafCount)).toBe(false);
    expect(verifyInclusionPathAtIndex(action, path, root, 0, 2 ** 52)).toBe(false);
  });
});
