#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/generate-indexed-inclusion-proof.cjs [leaves.json index | -h | --help]',
  '',
  'Without arguments, prints the indexed inclusion disclosure for index 2 of a five-action sample tree.',
  'With a JSON file containing an array of 32-byte action digests and a zero-based index,',
  'prints {"action":"0x...","path":[...],"root":"0x...","index":2,"leafCount":5} for verify-indexed-inclusion.cjs.',
].join('\n');

const args = process.argv.slice(2);
const isHelp = args.length === 1 && (args[0] === '-h' || args[0] === '--help');
const isSample = args.length === 0;
const isFileInput = args.length === 2;

function fail(message, code) {
  console.error(message);
  process.exitCode = code;
}

function parseIndex(value) {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) return undefined;
  const index = Number(value);
  return Number.isSafeInteger(index) ? index : undefined;
}

function disclosureFor(tree, index) {
  return {
    action: tree.getLeaf(index),
    path: tree.getInclusionPath(index),
    root: tree.getRoot(),
    index,
    leafCount: tree.getLeafCount(),
  };
}

if (isHelp) {
  console.log(usage);
} else if (!isSample && !isFileInput) {
  fail(usage, 2);
} else if (isFileInput && (args[0].startsWith('-') || parseIndex(args[1]) === undefined)) {
  fail(usage, 2);
} else {
  const { AgentStateTree, verifyInclusionPathAtIndex } = require('../dist/index.js');

  let leaves;
  let index;
  let errorPrefix = '';
  if (isSample) {
    leaves = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
    index = 2;
  } else {
    errorPrefix = 'Unable to generate indexed disclosure: ';
    index = parseIndex(args[1]);
    try {
      leaves = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      leaves = undefined;
      fail(`${errorPrefix}${error.message}`, 1);
    }
  }

  if (leaves !== undefined) {
    try {
      if (!Array.isArray(leaves)) {
        throw new TypeError('Leaves JSON must be an array of 32-byte action digests');
      }
      if (index >= leaves.length) {
        throw new RangeError('Leaf index outside the state tree');
      }
      const tree = new AgentStateTree(leaves);
      const disclosure = disclosureFor(tree, index);
      if (!verifyInclusionPathAtIndex(
        disclosure.action,
        disclosure.path,
        disclosure.root,
        disclosure.index,
        disclosure.leafCount
      )) {
        throw new Error('Generated indexed disclosure failed verification');
      }
      console.log(JSON.stringify(disclosure, null, 2));
    } catch (error) {
      fail(`${errorPrefix}${error.message}`, 1);
    }
  }
}
