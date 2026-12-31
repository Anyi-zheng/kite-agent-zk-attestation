#!/usr/bin/env node
const { readFileSync } = require('node:fs');

const HEX_DIGEST = /^0x[0-9a-fA-F]{64}$/;

const usage = [
  'Usage: node examples/state-tree-stats.cjs [actions.json | -h | --help]',
  '',
  'Builds a local AgentStateTree from a JSON array of 32-byte action digests',
  '(or {"actions":[...]}) and prints a JSON summary: leaf count, unique leaf',
  'count, duplicate indexes, root, tree height, and inclusion path checks.',
  'Without arguments, summarizes a five-action sample containing one duplicate.',
].join('\n');

function parseActionsDocument(document) {
  const actions = Array.isArray(document) ? document : document?.actions;
  if (!Array.isArray(actions)) {
    throw new TypeError('expected a JSON array of actions or an object with an actions array');
  }
  const snapshot = [];
  for (let index = 0; index < actions.length; index++) {
    const action = Object.hasOwn(actions, index) ? actions[index] : undefined;
    if (typeof action !== 'string' || !HEX_DIGEST.test(action)) {
      throw new TypeError(`action at index ${index} must be a 32-byte hex string`);
    }
    snapshot.push(action);
  }
  return snapshot;
}

function computeTreeStats(actions) {
  const validActions = parseActionsDocument(actions);
  const { AgentStateTree, verifyInclusionPath } = require('../dist/index.js');
  const tree = new AgentStateTree(validActions);
  const leaves = tree.getLeaves();
  const root = tree.getRoot();
  const firstIndexByLeaf = new Map();
  const duplicateIndexes = [];
  for (let index = 0; index < leaves.length; index++) {
    const key = leaves[index].toLowerCase();
    if (firstIndexByLeaf.has(key)) {
      duplicateIndexes.push(index);
    } else {
      firstIndexByLeaf.set(key, index);
    }
  }

  let maxInclusionPathLength = 0;
  let allPathsVerified = true;
  for (let index = 0; index < leaves.length; index++) {
    const path = tree.getInclusionPath(index);
    if (path.length > maxInclusionPathLength) maxInclusionPathLength = path.length;
    if (!verifyInclusionPath(leaves[index], path, root)) allPathsVerified = false;
  }

  return {
    leafCount: tree.getLeafCount(),
    uniqueLeafCount: firstIndexByLeaf.size,
    duplicateIndexes,
    height: leaves.length <= 1 ? 0 : Math.ceil(Math.log2(leaves.length)),
    root,
    maxInclusionPathLength,
    allPathsVerified,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
  } else if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    let document;
    if (args.length === 0) {
      document = ['11', '22', '33', '11', '44'].map((byte) => `0x${byte.repeat(32)}`);
    } else {
      try {
        document = JSON.parse(readFileSync(args[0], 'utf8'));
      } catch (error) {
        console.error(`Unable to read actions file: ${error.message}`);
        process.exitCode = 2;
      }
    }
    if (document !== undefined) {
      try {
        console.log(JSON.stringify(computeTreeStats(document), null, 2));
      } catch (error) {
        console.error(`Invalid actions: ${error.message}`);
        process.exitCode = 2;
      }
    }
  }
}

module.exports = { computeTreeStats, parseActionsDocument };
