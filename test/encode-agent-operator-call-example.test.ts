import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { decodeFunctionData, parseAbi, zeroAddress } from 'viem';

const script = fileURLToPath(new URL('../examples/encode-agent-operator-call.cjs', import.meta.url));
const abi = parseAbi(['function setAgentOperator(bytes32 agentId, address operator)']);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function decodeCalldata(calldata: string) {
  const decoded = decodeFunctionData({ abi, data: calldata as `0x${string}` });
  expect(decoded.functionName).toBe('setAgentOperator');
  return decoded.args;
}

describe('encode-agent-operator-call example CLI', () => {
  it('prints usage for help and rejects malformed arguments without stdout', () => {
    for (const args of [['--help'], ['-h']]) {
      const help = run(args);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/encode-agent-operator-call\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], ['a'], ['a', 'b', 'c'], [''], ['--help', 'extra']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/encode-agent-operator-call\.cjs/);
    }
  });

  it('encodes the sample registration with a non-zero agent ID and operator', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const [agentId, operator] = decodeCalldata(report.calldata);
    expect(agentId).toBe('0x' + 'aa'.repeat(32));
    expect(operator?.toLowerCase()).toBe('0x' + '11'.repeat(20));
    expect(report.agentId).toBe(agentId);
    expect(report.operator.toLowerCase()).toBe(operator?.toLowerCase());
  });

  it('accepts any address casing and permits the zero operator to clear registration', () => {
    const agentId = '0x' + 'AB'.repeat(32);
    const operator = '0x' + 'CD'.repeat(20);
    const result = run([agentId, operator.toUpperCase().replace('0X', '0x')]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const report = JSON.parse(result.stdout);
    const [decodedAgent, decodedOperator] = decodeCalldata(report.calldata);
    expect(decodedAgent?.toLowerCase()).toBe(agentId.toLowerCase());
    expect(decodedOperator?.toLowerCase()).toBe(operator.toLowerCase());

    const clear = run([agentId, zeroAddress]);
    expect(clear.status).toBe(0);
    const [clearAgent, clearOperator] = decodeCalldata(JSON.parse(clear.stdout).calldata);
    expect(clearAgent?.toLowerCase()).toBe(agentId.toLowerCase());
    expect(clearOperator).toBe(zeroAddress);
  });

  it('rejects the zero agent ID sentinel and malformed hex inputs', () => {
    const cases: Array<[string[], RegExp]> = [
      [['0x' + '0'.repeat(64), '0x' + '11'.repeat(20)], /zero sentinel/],
      [['0x1234', '0x' + '11'.repeat(20)], /32-byte hex string/],
      [['0x' + 'aa'.repeat(32), '0x1234'], /20-byte hex address/],
      [['0x' + 'zz'.repeat(32), '0x' + '11'.repeat(20)], /32-byte hex string/],
    ];
    for (const [args, expected] of cases) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(expected);
    }
  });
});
