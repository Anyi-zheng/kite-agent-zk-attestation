import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeEventTopics, getAddress, keccak256, toHex } from 'viem';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { AGENT_OPERATOR_EVENT_ABI, decodeAgentOperatorUpdated } = require('../examples/decode-agent-operator-event.cjs');

const script = fileURLToPath(new URL('../examples/decode-agent-operator-event.cjs', import.meta.url));
const ZERO = '0x0000000000000000000000000000000000000000';
const AGENT_ID = '0x' + 'ab'.repeat(32);
const OPERATOR = '0x1234567890abcdef1234567890abcdef12345678';
const NEXT = '0xfedcba0987654321fedcba0987654321fedcba09';

function operatorLog(agentId: string, previousOperator: string, newOperator: string) {
  return {
    topics: encodeEventTopics({
      abi: AGENT_OPERATOR_EVENT_ABI,
      eventName: 'AgentOperatorUpdated',
      args: { agentId, previousOperator, newOperator },
    }),
    data: '0x',
  };
}

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('decode-agent-operator-event example CLI', () => {
  it('decodes operator registration and rotation with checksummed addresses', () => {
    expect(decodeAgentOperatorUpdated(operatorLog(AGENT_ID, ZERO, OPERATOR))).toEqual({
      eventName: 'AgentOperatorUpdated',
      agentId: AGENT_ID,
      previousOperator: getAddress(ZERO),
      newOperator: getAddress(OPERATOR),
    });
    expect(decodeAgentOperatorUpdated(operatorLog(AGENT_ID, OPERATOR, NEXT))).toEqual({
      eventName: 'AgentOperatorUpdated',
      agentId: AGENT_ID,
      previousOperator: getAddress(OPERATOR),
      newOperator: getAddress(NEXT),
    });
  });

  it('matches topic0 case-insensitively and normalizes the agent id', () => {
    const log = operatorLog(AGENT_ID, ZERO, OPERATOR);
    const upperTopic0 = log.topics[0].toUpperCase().replace('0X', '0x');
    const upperAgentId = log.topics[1].toUpperCase().replace('0X', '0x');
    const decoded = decodeAgentOperatorUpdated({
      topics: [upperTopic0, upperAgentId, log.topics[2].toLowerCase(), log.topics[3].toLowerCase()],
      data: '0x',
    });
    expect(decoded).toEqual({
      eventName: 'AgentOperatorUpdated',
      agentId: AGENT_ID,
      previousOperator: getAddress(ZERO),
      newOperator: getAddress(OPERATOR),
    });
  });

  it('rejects malformed or unrelated logs', () => {
    const valid = operatorLog(AGENT_ID, OPERATOR, NEXT);
    expect(() => decodeAgentOperatorUpdated('not-a-log')).toThrow(/log must be an object/);
    expect(() => decodeAgentOperatorUpdated(null)).toThrow(/log must be an object/);
    expect(() => decodeAgentOperatorUpdated([])).toThrow(/log must be an object/);
    expect(() => decodeAgentOperatorUpdated({})).toThrow(/must have 4 topics/);
    expect(() => decodeAgentOperatorUpdated({ ...valid, topics: valid.topics.slice(0, 3) }))
      .toThrow(/must have 4 topics/);
    expect(() => decodeAgentOperatorUpdated({ ...valid, topics: [...valid.topics, valid.topics[0]] }))
      .toThrow(/must have 4 topics/);
    expect(() => decodeAgentOperatorUpdated({ ...valid, topics: [valid.topics[0], '0x1234', valid.topics[2], valid.topics[3]] }))
      .toThrow(/topic 1 must be a 32-byte hex string/);
    expect(() => decodeAgentOperatorUpdated({ ...valid, topics: [null, ...valid.topics.slice(1)] }))
      .toThrow(/topic 0 must be a 32-byte hex string/);
    expect(() => decodeAgentOperatorUpdated({
      ...valid,
      topics: [keccak256(toHex('VerifierUpdated(address,address)')), ...valid.topics.slice(1)],
    })).toThrow(/not an AgentOperatorUpdated event/);
    expect(() => decodeAgentOperatorUpdated({
      ...valid,
      topics: [valid.topics[0], valid.topics[1], `0x${'11'.repeat(32)}`, valid.topics[3]],
    })).toThrow(/must encode 20-byte addresses/);
    expect(() => decodeAgentOperatorUpdated({
      ...valid,
      topics: [valid.topics[0], valid.topics[1], valid.topics[2], `0x1${'0'.repeat(63)}`],
    })).toThrow(/must encode 20-byte addresses/);
    expect(() => decodeAgentOperatorUpdated({ ...valid, data: '0x1234' }))
      .toThrow(/must not contain extra data/);
  });

  it('prints the built-in sample event as JSON', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      eventName: 'AgentOperatorUpdated',
      agentId: AGENT_ID,
      previousOperator: getAddress(ZERO),
      newOperator: getAddress(OPERATOR),
    });
  });

  it('prints usage for help and rejects invalid argument shapes', () => {
    for (const flag of ['--help', '-h']) {
      const help = run([flag]);
      expect(help.status).toBe(0);
      expect(help.stdout).toMatch(/^Usage: node examples\/decode-agent-operator-event\.cjs/);
      expect(help.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json']]) {
      const bad = run(args);
      expect(bad.status).toBe(2);
      expect(bad.stderr).toMatch(/^Usage: node examples\/decode-agent-operator-event\.cjs/);
    }
  });

  it('decodes a saved log file and reports input failures', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-agent-operator-'));
    try {
      const logFile = join(dir, 'log.json');
      writeFileSync(logFile, JSON.stringify(operatorLog(AGENT_ID, OPERATOR, NEXT)));
      const ok = run([logFile]);
      expect(ok.status).toBe(0);
      expect(ok.stderr).toBe('');
      expect(JSON.parse(ok.stdout)).toEqual({
        eventName: 'AgentOperatorUpdated',
        agentId: AGENT_ID,
        previousOperator: getAddress(OPERATOR),
        newOperator: getAddress(NEXT),
      });

      const malformed = join(dir, 'malformed.json');
      writeFileSync(malformed, '{not json');
      for (const file of [malformed, join(dir, 'missing.json')]) {
        const bad = run([file]);
        expect(bad.status).toBe(2);
        expect(bad.stderr).toMatch(/^Unable to read log:/);
      }

      const unrelated = join(dir, 'unrelated.json');
      writeFileSync(unrelated, JSON.stringify({ topics: [keccak256(toHex('Other()'))], data: '0x' }));
      const rejected = run([unrelated]);
      expect(rejected.status).toBe(1);
      expect(rejected.stdout).toBe('');
      expect(rejected.stderr).toMatch(/^Unable to decode AgentOperatorUpdated event:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
