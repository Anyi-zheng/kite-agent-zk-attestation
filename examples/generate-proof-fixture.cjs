#!/usr/bin/env node
const usage = [
  'Usage: node examples/generate-proof-fixture.cjs [options]',
  '',
  'Prints a deterministic, JSON-safe AgentExecutionProof fixture.',
  'computationEpoch is emitted as a canonical decimal string so uint256',
  'values survive JSON round trips; pass BigInt(value) to the schema.',
  '',
  'Options:',
  '  --agent-id <bytes32>           Default 0x11...11',
  '  --state-hash <bytes32>         Default 0x22...22',
  '  --epoch <uint256>              Default 42 (decimal or 0x-prefixed)',
  '  --x402-receipt-hash <bytes32>  Default 0x33...33',
  '  --zk-proof <hex>               Default 0x1234567890abcdef',
  '  --timestamp <safe integer>     Optional positive timestamp metadata',
  '  -h, --help                     Show this help',
].join('\n');

const flags = new Map([
  ['--agent-id', 'agentId'],
  ['--state-hash', 'stateHash'],
  ['--epoch', 'epoch'],
  ['--x402-receipt-hash', 'x402ReceiptHash'],
  ['--zk-proof', 'zkProof'],
  ['--timestamp', 'timestamp'],
]);

function fail(message) {
  if (message) console.error(message);
  console.error(usage);
  process.exitCode = 2;
}

function main(args) {
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    console.log(usage);
    return;
  }
  if (args.includes('-h') || args.includes('--help')) {
    fail('Help cannot be combined with other arguments');
    return;
  }

  const options = {
    agentId: `0x${'11'.repeat(32)}`,
    stateHash: `0x${'22'.repeat(32)}`,
    epoch: '42',
    x402ReceiptHash: `0x${'33'.repeat(32)}`,
    zkProof: '0x1234567890abcdef',
    timestamp: undefined,
  };
  const seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    const key = flags.get(flag);
    if (!key) {
      fail(`Unknown option: ${flag}`);
      return;
    }
    if (seen.has(key)) {
      fail(`Duplicate option: ${flag}`);
      return;
    }
    if (i + 1 >= args.length) {
      fail(`Missing value for ${flag}`);
      return;
    }
    seen.add(key);
    options[key] = args[i + 1];
  }

  if (!/^(?:0|[1-9][0-9]*|0x[0-9a-fA-F]+)$/.test(options.epoch)) {
    fail('Invalid --epoch: expected a non-negative decimal or 0x-prefixed integer');
    return;
  }
  let computationEpoch;
  try {
    computationEpoch = BigInt(options.epoch);
  } catch {
    fail('Invalid --epoch: value is not an integer');
    return;
  }

  const candidate = {
    agentId: options.agentId,
    stateHash: options.stateHash,
    computationEpoch,
    x402ReceiptHash: options.x402ReceiptHash,
    zkProof: options.zkProof,
  };
  if (options.timestamp !== undefined) {
    if (!/^[1-9][0-9]*$/.test(options.timestamp)) {
      fail('Invalid --timestamp: expected a positive decimal integer');
      return;
    }
    const timestamp = Number(options.timestamp);
    if (!Number.isSafeInteger(timestamp)) {
      fail('Invalid --timestamp: value exceeds Number.MAX_SAFE_INTEGER');
      return;
    }
    candidate.timestamp = timestamp;
  }

  let AgentExecutionProofSchema;
  try {
    ({ AgentExecutionProofSchema } = require('../dist/index.js'));
  } catch {
    fail('Build the package first: npm run build');
    return;
  }

  const parsed = AgentExecutionProofSchema.safeParse(candidate);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'proof'}: ${issue.message}`)
      .join(', ');
    fail(`Invalid proof fixture: ${detail}`);
    return;
  }

  const fixture = {
    agentId: parsed.data.agentId,
    stateHash: parsed.data.stateHash,
    computationEpoch: parsed.data.computationEpoch.toString(10),
    x402ReceiptHash: parsed.data.x402ReceiptHash,
    zkProof: parsed.data.zkProof,
  };
  if (parsed.data.timestamp !== undefined) fixture.timestamp = parsed.data.timestamp;
  console.log(JSON.stringify(fixture, null, 2));
}

main(process.argv.slice(2));
