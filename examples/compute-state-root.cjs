#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const usage = [
  'Usage: node examples/compute-state-root.cjs [actions.json | -h | --help]',
  '',
  'Computes the Kite state-tree root for an ordered JSON array of 32-byte',
  'action digests and prints the verified inclusion path for every leaf.',
  'Without arguments, uses a five-action sample tree.',
].join('\n');

const SAMPLE_ACTIONS = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
const ACTION_PATTERN = /^0x[0-9a-fA-F]{64}$/;

function validateActions(raw) {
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

function computeStateRoot(rawActions) {
  const actions = validateActions(rawActions);
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');
  const tree = new AgentStateTree(actions);
  const root = tree.getRoot();
  const inclusionPaths = actions.map((action, index) => {
    const path = tree.getInclusionPath(index);
    if (!verifyInclusionPath(action, path, root)) {
      throw new Error(`inclusion path ${index} failed verification against the computed root`);
    }
    return { index, path };
  });
  return { root, leafCount: tree.getLeafCount(), inclusionPaths };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let input = SAMPLE_ACTIONS;
  if (args.length === 1) {
    try {
      input = JSON.parse(readFileSync(args[0], 'utf8'));
    } catch (error) {
      console.error(`Unable to read actions: ${error.message}`);
      process.exitCode = 2;
      input = undefined;
    }
  }
  if (input !== undefined) {
    try {
      console.log(JSON.stringify(computeStateRoot(input), null, 2));
    } catch (error) {
      console.error(`Unable to compute state root: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

module.exports = { computeStateRoot };
