import { describe, expect, it } from 'vitest';
import { type Hex } from 'viem';
import { AgentStateTree } from '../src/state-tree.js';

const validLeaf = ('0x' + '11'.repeat(32)) as Hex;
const invalidLeafError = 'Action leaves must be 32-byte hex digests';

const nonStringLeaves: ReadonlyArray<readonly [string, unknown]> = [
  ['null', null],
  ['undefined', undefined],
  ['number', 7],
  ['bigint', 1n],
  ['boolean', true],
  ['plain object', { digest: validLeaf }],
  ['array', [validLeaf]],
  ['String object', new String(validLeaf)],
];

describe('AgentStateTree runtime leaf types', () => {
  it.each(nonStringLeaves)('rejects a non-string initial leaf (%s)', (_label, leaf) => {
    expect(() => new AgentStateTree([leaf] as unknown as Hex[])).toThrow(invalidLeafError);
  });

  it.each(nonStringLeaves)('rejects a non-string inserted leaf (%s)', (_label, leaf) => {
    const tree = new AgentStateTree([validLeaf]);
    expect(() => tree.insertActionLeaf(leaf as Hex)).toThrow(invalidLeafError);
  });
});
