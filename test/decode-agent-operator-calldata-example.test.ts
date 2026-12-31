import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { encodeFunctionData, parseAbi } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-agent-operator-calldata.cjs', import.meta.url));
const require = createRequire(import.meta.url);
const { decodeAgentOperatorCalldata } = require('../examples/decode-agent-operator-calldata.cjs');

const ABI = parseAbi(['function setAgentOperator(bytes32 agentId, address operator)']);
const SELECTOR = '0x823b0827';
const AGENT_ID = `0x${'11'.repeat(32)}`;
const OPERATOR = '0x52908400098527886E0F7030069857D2E4169EE7';
const ZERO_OPERATOR = `0x${'0'.repeat(40)}`;

function encode(agentId = AGENT_ID, operator = OPERATOR) {
  return encodeFunctionData({ abi: ABI, functionName: 'setAgentOperator', args: [agentId, operator] });
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-agent-operator-calldata example CLI', () => {
  it('prints usage for help and rejects usage errors', () => {
    for (const flag of ['-h', '--help']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stderr).toBe('');
      expect(help.stdout).toMatch(/^Usage: node examples\/decode-agent-operator-calldata\.cjs/);
    }
    for (const args of [['--unknown'], ['',], [encode(), encode()]]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stdout).toBe('');
      expect(bad.stderr).toMatch(/^Usage: node examples\/decode-agent-operator-calldata\.cjs/);
    }
  });

  it('decodes the built-in sample into a JSON report', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      functionName: 'setAgentOperator',
      selector: SELECTOR,
      agentId: AGENT_ID,
      operator: OPERATOR,
      clearsOperator: false,
    });
  });

  it('decodes calldata arguments, normalizes the address, and accepts uppercase hex', () => {
    const result = run([encode()]);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).operator).toBe(OPERATOR);

    const uppercase = `0X${encode().slice(2).toUpperCase()}`;
    const uppercaseRun = run([`0x${uppercase.slice(2)}`]);
    expect(uppercaseRun.status).toBe(0);
    expect(JSON.parse(uppercaseRun.stdout)).toEqual(decodeAgentOperatorCalldata(encode()));

    const lowercaseOperator = encode(AGENT_ID, OPERATOR.toLowerCase());
    expect(decodeAgentOperatorCalldata(lowercaseOperator).operator).toBe(OPERATOR);
  });

  it('flags a zero operator address as clearing the registration', () => {
    const decoded = decodeAgentOperatorCalldata(encode(AGENT_ID, ZERO_OPERATOR));
    expect(decoded.operator).toBe(ZERO_OPERATOR);
    expect(decoded.clearsOperator).toBe(true);

    const cli = run([encode(AGENT_ID, ZERO_OPERATOR)]);
    expect(cli.status).toBe(0);
    expect(JSON.parse(cli.stdout).clearsOperator).toBe(true);
  });

  it('rejects the zero agentId sentinel and malformed calldata', () => {
    const zeroAgent = encode(`0x${'0'.repeat(64)}`, OPERATOR);
    const zeroRun = run([zeroAgent]);
    expect(zeroRun.status).toBe(1);
    expect(zeroRun.stderr).toContain('zero sentinel');
    expect(() => decodeAgentOperatorCalldata(zeroAgent)).toThrow(/zero sentinel/);

    const badInputs = [
      'not-hex',
      '0x123',
      encode().slice(0, -2),
      `${encode()}00`,
      `0xdeadbeef${encode().slice(10)}`,
      `${SELECTOR}${'11'.repeat(32)}${'ff'.repeat(12)}${'22'.repeat(20)}`,
    ];
    for (const input of badInputs) {
      expect(() => decodeAgentOperatorCalldata(input)).toThrow();
      const result = run([input]);
      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).not.toBe('');
    }
  });
});
