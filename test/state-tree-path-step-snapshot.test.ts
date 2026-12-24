import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree, verifyInclusionPath } from '../src/state-tree.js';

const leafA = ('0x' + '11'.repeat(32)) as Hex;
const leafB = ('0x' + '22'.repeat(32)) as Hex;

describe('verifyInclusionPath step snapshots', () => {
  it('reads a step hash once and ignores later getter changes', () => {
    const tree = new AgentStateTree([leafA, leafB]);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let hashReads = 0;
    const step = {
      get hash(): Hex {
        hashReads++;
        // The first read is a valid sibling digest; later reads must not be used.
        return hashReads === 1 ? path[0].hash : (undefined as unknown as Hex);
      },
      position: path[0].position,
    };

    expect(verifyInclusionPath(leafA, [step], root)).toBe(true);
    expect(hashReads).toBe(1);
  });

  it('rejects a step whose first hash read is malformed even if later reads are valid', () => {
    const tree = new AgentStateTree([leafA, leafB]);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let hashReads = 0;
    const step = {
      get hash(): Hex {
        hashReads++;
        return hashReads === 1 ? ('0x01' as Hex) : path[0].hash;
      },
      position: path[0].position,
    };

    expect(verifyInclusionPath(leafA, [step], root)).toBe(false);
    expect(hashReads).toBe(1);
  });

  it('does not accept a malformed position followed by a valid one on reread', () => {
    const tree = new AgentStateTree([leafA, leafB]);
    const root = tree.getRoot();
    const path = tree.getInclusionPath(0);
    let positionReads = 0;
    const step = {
      hash: path[0].hash,
      get position(): 'left' | 'right' {
        positionReads++;
        return (positionReads === 1 ? 'sideways' : 'right') as 'left' | 'right';
      },
    };

    expect(verifyInclusionPath(leafA, [step], root)).toBe(false);
    expect(positionReads).toBe(1);
  });

  it('still verifies a normal path after snapshotting step fields', () => {
    const tree = new AgentStateTree([leafA, leafB]);
    for (let index = 0; index < 2; index++) {
      const path = tree.getInclusionPath(index).map((step) => ({
        get hash() { return step.hash; },
        get position() { return step.position; },
      }));
      expect(verifyInclusionPath(index === 0 ? leafA : leafB, path, tree.getRoot())).toBe(true);
    }
  });
});
