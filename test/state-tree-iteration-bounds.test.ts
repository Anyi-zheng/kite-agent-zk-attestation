import { describe, expect, it } from 'vitest';
import { type Hex, concatHex, keccak256 } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPath } from '../src/state-tree.js';

const LEAF = ('0x' + '11'.repeat(32)) as Hex;
const SIBLING = ('0x' + '22'.repeat(32)) as Hex;
const STEP: MerkleStep = { hash: SIBLING, position: 'right' };

function chainRoot(action: Hex, steps: readonly MerkleStep[]): Hex {
  let node = keccak256(concatHex(['0x00', action]));
  for (const { hash, position } of steps) {
    const pair: Hex[] = position === 'left' ? [hash, node] : [node, hash];
    node = keccak256(concatHex(['0x01', ...pair]));
  }
  return node;
}

describe('inclusion path iteration bounds', () => {
  it('ignores a custom Symbol.iterator on the disclosure array', () => {
    const tree = new AgentStateTree([LEAF]);
    const path = [] as unknown as MerkleStep[];
    let iteratorCalled = false;
    Object.defineProperty(path, Symbol.iterator, {
      value: () => {
        iteratorCalled = true;
        return [STEP][Symbol.iterator]();
      },
    });

    expect(verifyInclusionPath(LEAF, path, tree.getRoot())).toBe(true);
    expect(iteratorCalled).toBe(false);
  });

  it('rejects a custom iterator that yields more steps than the depth cap', () => {
    const steps = Array.from({ length: 257 }, () => STEP);
    const root = chainRoot(LEAF, steps);
    const path = [] as unknown as MerkleStep[];
    Object.defineProperty(path, Symbol.iterator, {
      value: () => steps[Symbol.iterator](),
    });

    expect(verifyInclusionPath(LEAF, path, root)).toBe(false);
  });

  it('does not process steps appended by an accessor read after the length check', () => {
    let reads = 0;
    const path: MerkleStep[] = [];
    Object.defineProperty(path, 0, {
      get: () => {
        reads++;
        path.push(STEP);
        return STEP;
      },
      enumerable: true,
      configurable: true,
    });
    const root = chainRoot(LEAF, [STEP, STEP]);

    expect(verifyInclusionPath(LEAF, path, root)).toBe(false);
    expect(reads).toBe(1);
  });
});
