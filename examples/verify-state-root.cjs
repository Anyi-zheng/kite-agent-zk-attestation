#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const SAMPLE_ACTIONS = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
const SAMPLE_ROOT = '0x9649d2b300d317f168dd1ac9b6c8db26888dc5cb4d28bd394e22fa75d0cb1952';
const ACTION_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const ROOT_PATTERN = /^0x[0-9a-fA-F]{64}$/;

const usage = [
  'Usage: node examples/verify-state-root.cjs [actions.json expected-root | -h | --help]',
  '',
  'Builds an AgentStateTree from an ordered JSON array of 32-byte action digests,',
  'recomputes its root, and compares it with the independently trusted root.',
  'Hex casing is ignored in the root comparison.',
  'Without arguments, verifies a built-in five-action sample tree.',
  'Exit codes: 0 match, 1 mismatch, 2 usage or input error.',
].join('\n');

function parseActions(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('actions must be a non-empty JSON array of 32-byte hex strings');
  }
  return raw.map((action, index) => {
    if (typeof action !== 'string' || !ACTION_PATTERN.test(action)) {
      throw new Error(`action at index ${index} must be a 32-byte hex string (0x + 64 hex chars)`);
    }
    return action;
  });
}

function verifyStateRoot(rawActions, expectedRoot) {
  if (typeof expectedRoot !== 'string' || !ROOT_PATTERN.test(expectedRoot)) {
    throw new Error('expected root must be a 32-byte hex string (0x + 64 hex chars)');
  }
  const actions = parseActions(rawActions);
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');
  const tree = new AgentStateTree(actions);
  const computedRoot = tree.getRoot();
  for (let index = 0; index < actions.length; index++) {
    if (!verifyInclusionPath(actions[index], tree.getInclusionPath(index), computedRoot)) {
      throw new Error(`inclusion path ${index} failed verification against the computed root`);
    }
  }
  return {
    matches: computedRoot === expectedRoot.toLowerCase(),
    expectedRoot: expectedRoot.toLowerCase(),
    computedRoot,
    leafCount: tree.getLeafCount(),
  };
}

function readActions(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`Unable to read actions file: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid actions JSON: ${error.message}`);
  }
}

function main(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return 0;
  }
  if (
    args.length === 1 ||
    args.length > 2 ||
    args.some((arg) => typeof arg !== 'string' || arg.startsWith('-'))
  ) {
    console.error(usage);
    return 2;
  }

  try {
    const rawActions = args.length === 0 ? SAMPLE_ACTIONS : readActions(args[0]);
    const expectedRoot = args.length === 0 ? SAMPLE_ROOT : args[1];
    const result = verifyStateRoot(rawActions, expectedRoot);
    if (!result.matches) {
      console.error(`State root mismatch: expected ${result.expectedRoot}, computed ${result.computedRoot}`);
      return 1;
    }
    console.log(`State root verified: ${result.computedRoot}`);
    console.log(`Verified ${result.leafCount} inclusion paths`);
    return 0;
  } catch (error) {
    console.error(`State root check failed: ${error.message}`);
    return 2;
  }
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  SAMPLE_ACTIONS,
  SAMPLE_ROOT,
  main,
  parseActions,
  verifyStateRoot,
};
