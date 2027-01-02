#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { concatHex, keccak256 } = require('viem');

const usage = [
  'Usage: node examples/trace-inclusion-path.cjs [disclosure.json | -h | --help]',
  '',
  'Without arguments, traces inclusion for a five-action sample tree.',
  'With a JSON file, recomputes each node for {"action":"0x...","path":[...],"root":"0x..."}',
  'and exits 1 when the computed root does not match the trusted root.',
].join('\n');

const MAX_MERKLE_DEPTH = 256;
const DIGEST = /^0x[0-9a-fA-F]{64}$/;

function normalizeDisclosure(disclosure) {
  if (typeof disclosure !== 'object' || disclosure === null || Array.isArray(disclosure)) {
    return 'Disclosure must be a JSON object';
  }
  const action = disclosure.action;
  if (typeof action !== 'string' || !DIGEST.test(action)) {
    return 'Disclosure action must be a 32-byte hex digest';
  }
  const root = disclosure.root;
  if (typeof root !== 'string' || !DIGEST.test(root)) {
    return 'Disclosure root must be a 32-byte hex digest';
  }
  const rawPath = disclosure.path;
  if (!Array.isArray(rawPath)) {
    return 'Disclosure path must be an array';
  }
  if (rawPath.length > MAX_MERKLE_DEPTH) {
    return `Disclosure path must not exceed ${MAX_MERKLE_DEPTH} steps`;
  }
  const path = [];
  for (let index = 0; index < rawPath.length; index++) {
    const step = rawPath[index];
    if (typeof step !== 'object' || step === null || Array.isArray(step)) {
      return `Path step ${index + 1} must be an object`;
    }
    const hash = step.hash;
    const position = step.position;
    if (typeof hash !== 'string' || !DIGEST.test(hash)) {
      return `Path step ${index + 1} hash must be a 32-byte hex digest`;
    }
    if (position !== 'left' && position !== 'right') {
      return `Path step ${index + 1} position must be "left" or "right"`;
    }
    path.push({ hash, position });
  }
  return { action, root, path };
}

function traceDisclosure({ action, root, path }) {
  let node = keccak256(concatHex(['0x00', action]));
  const lines = [
    `Action: ${action}`,
    `Leaf hash: ${node}`,
  ];
  for (let index = 0; index < path.length; index++) {
    const { hash, position } = path[index];
    node = position === 'left'
      ? keccak256(concatHex(['0x01', hash, node]))
      : keccak256(concatHex(['0x01', node, hash]));
    lines.push(`Step ${index + 1} (${position}): ${hash} -> ${node}`);
  }
  const matches = node.toLowerCase() === root.toLowerCase();
  lines.push(`Computed root: ${node}`);
  lines.push(`Trusted root:  ${root}`);
  lines.push(matches ? 'Root matches trusted root' : 'Root mismatch');
  return { lines, matches };
}

function checkFile(file) {
  let disclosure;
  try {
    disclosure = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`Unable to read disclosure: ${error.message}`);
    process.exitCode = 2;
    return;
  }
  const normalized = normalizeDisclosure(disclosure);
  if (typeof normalized === 'string') {
    console.error(`Invalid disclosure: ${normalized}`);
    process.exitCode = 2;
    return;
  }
  const { lines, matches } = traceDisclosure(normalized);
  for (const line of lines) console.log(line);
  if (!matches) process.exitCode = 1;
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 1) {
  checkFile(args[0]);
} else {
  const { AgentStateTree } = require('../dist/index.js');
  const actions = ['11', '22', '33', '44', '55'].map((byte) => `0x${byte.repeat(32)}`);
  const tree = new AgentStateTree(actions);
  const index = 2;
  const { lines, matches } = traceDisclosure({
    action: actions[index],
    path: tree.getInclusionPath(index),
    root: tree.getRoot(),
  });
  for (const line of lines) console.log(line);
  if (!matches) throw new Error('Sample inclusion path did not match the sample root');
}
