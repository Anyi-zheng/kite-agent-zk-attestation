import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { checkReceipt } = require('../examples/check-batch-receipt.cjs') as {
  checkReceipt: (receipt: unknown, commitment: string) => void;
};

const commitment = '0xda25a9481b7c98081d013006173b0670426e6d2a792dcdc8c6749d406ce92a09';
const digest = '0x' + '44'.repeat(32);
const proof = {
  computationEpoch: '9007199254740993',
};

describe('check-batch-receipt malformed receipt shape validation', () => {
  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'receipt'],
  ])('rejects %s instead of leaking a destructuring error', (_label, receipt) => {
    expect(() => checkReceipt(receipt, commitment)).toThrow('receipt must be a JSON object');
  });

  it.each([
    ['missing', { index: 0, proof }],
    ['null', { index: 0, proofDigests: null, proof }],
    ['an object', { index: 0, proofDigests: {}, proof }],
    ['a string', { index: 0, proofDigests: 'abcd', proof }],
  ])('rejects %s proofDigests with a clear error', (_label, receipt) => {
    expect(() => checkReceipt(receipt, commitment)).toThrow('proofDigests must be an array');
  });

  it.each([
    ['missing', { index: 0, proofDigests: [digest] }],
    ['null', { index: 0, proofDigests: [digest], proof: null }],
    ['an array', { index: 0, proofDigests: [digest], proof: [] }],
  ])('rejects %s proof with a clear error', (_label, receipt) => {
    expect(() => checkReceipt(receipt, commitment)).toThrow('proof must be a JSON object');
  });
});
