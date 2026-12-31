#!/usr/bin/env node
const { encodeFunctionData, getAddress } = require('viem');

const usage = [
  'Usage: node examples/encode-agent-operator-call.cjs [agent-id operator | -h | --help]',
  '',
  'Encodes setAgentOperator(bytes32 agentId, address operator) calldata for KiteAgentZKAttestation.',
  'The agent ID must be a non-zero bytes32 hex value; pass the zero address as operator to clear',
  'a registration and return the agent to owner-only submission.',
].join('\n');

const SET_AGENT_OPERATOR_ABI = [{
  type: 'function',
  name: 'setAgentOperator',
  stateMutability: 'nonpayable',
  inputs: [
    { name: 'agentId', type: 'bytes32' },
    { name: 'operator', type: 'address' },
  ],
  outputs: [],
}];

const ZERO_AGENT_ID = '0x' + '0'.repeat(64);

function encodeSetAgentOperator(agentId, operator) {
  if (typeof agentId !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(agentId)) {
    throw new Error('agentId must be a 32-byte hex string (0x + 64 hex chars)');
  }
  if (agentId.toLowerCase() === ZERO_AGENT_ID) {
    throw new Error('agentId must not be the zero sentinel');
  }
  if (typeof operator !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(operator)) {
    throw new Error('operator must be a 20-byte hex address');
  }
  // Normalize the address checksum; ABI encoding uses the same 20 bytes for any casing.
  const checksummedOperator = getAddress(operator.toLowerCase());
  return {
    agentId,
    operator: checksummedOperator,
    calldata: encodeFunctionData({
      abi: SET_AGENT_OPERATOR_ABI,
      functionName: 'setAgentOperator',
      args: [agentId, checksummedOperator],
    }),
  };
}

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
  console.log(usage);
} else if (
  (args.length !== 0 && args.length !== 2) ||
  args.some(arg => arg.startsWith('-'))
) {
  console.error(usage);
  process.exitCode = 2;
} else if (args.length === 0) {
  console.log(JSON.stringify(encodeSetAgentOperator(
    '0x' + 'aa'.repeat(32),
    '0x' + '11'.repeat(20)
  ), null, 2));
} else {
  try {
    console.log(JSON.stringify(encodeSetAgentOperator(args[0], args[1]), null, 2));
  } catch (error) {
    console.error(`Invalid arguments: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
