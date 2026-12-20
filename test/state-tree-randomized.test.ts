import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

function randomDigest(rng: () => number): Hex {
  let hex = '0x';
  for (let i = 0; i < 64; i++) hex += randomInt(rng, 16).toString(16);
  return hex as Hex;
}

/** Return a different 32-byte digest by flipping the first nibble. */
function toggleNibble(digest: Hex): Hex {
  const first = digest[2];
  return (`0x${first === '0' ? '1' : '0'}${digest.slice(3)}`) as Hex;
}

describe('AgentStateTree randomized invariants', () => {
  it('keeps rooted inclusion paths consistent with fresh rebuilds across seeded trees', () => {
    const rng = mulberry32(0x5eed1234);

    for (let round = 0; round < 40; round++) {
      const size = randomInt(rng, 25);
      const leaves = Array.from({ length: size }, () => randomDigest(rng));
      if (size > 3 && rng() < 0.35) {
        const source = randomInt(rng, size);
        const target = randomInt(rng, size);
        leaves[target] = leaves[source];
      }

      const tree = new AgentStateTree();
      const expectedRoot = new AgentStateTree(leaves).getRoot();
      if (size === 0) {
        expect(tree.getRoot()).toBe(expectedRoot);
        expect(tree.getLeaves()).toEqual([]);
        continue;
      }

      for (let i = 0; i < size; i++) {
        tree.insertActionLeaf(leaves[i]);
        if (rng() >= 0.4 && i !== size - 1) continue;

        const prefix = leaves.slice(0, i + 1);
        const rebuilt = new AgentStateTree(prefix);
        const root = rebuilt.getRoot();
        expect(tree.getRoot()).toBe(root);
        expect(tree.getLeaves()).toEqual(prefix);

        const index = randomInt(rng, prefix.length);
        const path = tree.getInclusionPath(index);
        expect(path).toEqual(rebuilt.getInclusionPath(index));
        expect(verifyInclusionPath(prefix[index], path, root)).toBe(true);
        expect(verifyInclusionPath(toggleNibble(prefix[index]), path, root)).toBe(false);
        expect(verifyInclusionPath(prefix[index], path, toggleNibble(root))).toBe(false);

        if (path.length > 0) {
          const stepIndex = randomInt(rng, path.length);
          const tampered = path.map((step, j) =>
            j === stepIndex ? { ...step, hash: toggleNibble(step.hash) } : step
          );
          expect(verifyInclusionPath(prefix[index], tampered, root)).toBe(false);
        }
      }

      expect(tree.getRoot()).toBe(expectedRoot);
      expect(tree.getLeaves()).toEqual(leaves);
    }
  });

  it('keeps cached roots and paths aligned after mixed initial leaves and appends', () => {
    const rng = mulberry32(0xc0ffee);

    for (let round = 0; round < 25; round++) {
      const initialSize = randomInt(rng, 12);
      const appendCount = randomInt(rng, 12);
      const initial = Array.from({ length: initialSize }, () => randomDigest(rng));
      const appended = Array.from({ length: appendCount }, () => randomDigest(rng));
      const tree = new AgentStateTree(initial);
      if (initialSize > 0) {
        // Warm the cache before appending so the incremental path is exercised.
        tree.getRoot();
        tree.getInclusionPath(randomInt(rng, initialSize));
      }

      for (let i = 0; i < appended.length; i++) {
        tree.insertActionLeaf(appended[i]);
        if (i % 3 !== 0 && i !== appended.length - 1) continue;
        const all = [...initial, ...appended.slice(0, i + 1)];
        const rebuilt = new AgentStateTree(all);
        expect(tree.getRoot()).toBe(rebuilt.getRoot());
        const index = randomInt(rng, all.length);
        expect(tree.getInclusionPath(index)).toEqual(rebuilt.getInclusionPath(index));
      }
    }
  });
});
