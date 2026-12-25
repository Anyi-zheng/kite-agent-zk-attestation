import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, type MerkleStep, verifyInclusionPathAtIndex } from '../src/state-tree.js';

const leaf = (byte: string): Hex => ('0x' + byte.repeat(32)) as Hex;
const leaves = ['11', '22', '33', '44'].map(leaf);

describe('verifyInclusionPathAtIndex step snapshots', () => {
  it('reads getter-backed step fields once when validating an indexed disclosure', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let hashReads = 0;
    let positionReads = 0;
    const firstStep = {
      get hash(): Hex {
        hashReads++;
        return hashReads === 1 ? path[0].hash : leaf('ff');
      },
      get position(): 'left' | 'right' {
        positionReads++;
        return positionReads === 1 ? path[0].position : 'left';
      },
    };

    expect(verifyInclusionPathAtIndex(leaves[0], [firstStep, path[1]], root, 0, leaves.length)).toBe(true);
    expect(hashReads).toBe(1);
    expect(positionReads).toBe(1);
  });

  it('rejects a malformed first hash read even if later reads would be valid', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let reads = 0;
    const firstStep = {
      get hash(): Hex {
        reads++;
        return reads === 1 ? ('0x01' as Hex) : path[0].hash;
      },
      position: path[0].position,
    };

    expect(verifyInclusionPathAtIndex(leaves[0], [firstStep, path[1]], root, 0, leaves.length)).toBe(false);
    expect(reads).toBe(1);
  });

  it('rejects a malformed first position read even if later reads would be valid', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let reads = 0;
    const firstStep = {
      hash: path[0].hash,
      get position(): 'left' | 'right' {
        reads++;
        return (reads === 1 ? 'sideways' : path[0].position) as 'left' | 'right';
      },
    };

    expect(verifyInclusionPathAtIndex(leaves[0], [firstStep, path[1]], root, 0, leaves.length)).toBe(false);
    expect(reads).toBe(1);
  });

  it('reads a lazy disclosure slot once so validation and hashing use the same step', () => {
    const tree = new AgentStateTree(leaves);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let slotReads = 0;
    const disclosure: MerkleStep[] = [];
    Object.defineProperty(disclosure, 0, {
      enumerable: true,
      configurable: true,
      get() {
        slotReads++;
        return slotReads === 1 ? path[0] : { ...path[0], hash: leaf('ff') };
      },
    });
    disclosure[1] = path[1];

    expect(verifyInclusionPathAtIndex(leaves[0], disclosure, root, 0, leaves.length)).toBe(true);
    expect(slotReads).toBe(1);
  });
});
