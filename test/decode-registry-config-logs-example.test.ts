import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeEventTopics, parseAbi } from 'viem';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/decode-registry-config-logs.cjs', import.meta.url));
const abi = parseAbi([
  'event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)',
  'event VerifierUpdated(address indexed oldVerifier, address indexed newVerifier)',
  'event AgentOperatorUpdated(bytes32 indexed agentId, address indexed previousOperator, address indexed newOperator)',
]);

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withLogFile(log: unknown, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-config-log-'));
  try {
    const path = join(dir, 'log.json');
    writeFileSync(path, typeof log === 'string' ? log : JSON.stringify(log));
    fn(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('registry configuration log decoder CLI', () => {
  it('prints usage for help and rejects malformed arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/decode-registry-config-logs\.cjs/);
    expect(help.stderr).toBe('');
    for (const args of [['--help', 'log.json'], ['--unknown'], [''], ['a.json', 'b.json']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stdout).toBe('');
      expect(result.stderr).toMatch(/^Usage: node examples\/decode-registry-config-logs\.cjs/);
    }
  });

  it('decodes all four configuration events in the sample run', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const decoded = JSON.parse(result.stdout);
    expect(decoded).toEqual([
      {
        eventName: 'OwnershipTransferStarted',
        args: { previousOwner: '0x' + '11'.repeat(20), newOwner: '0x' + '22'.repeat(20) },
      },
      {
        eventName: 'OwnershipTransferred',
        args: { previousOwner: '0x' + '11'.repeat(20), newOwner: '0x' + '22'.repeat(20) },
      },
      {
        eventName: 'VerifierUpdated',
        args: { oldVerifier: '0x' + '11'.repeat(20), newVerifier: '0x' + '22'.repeat(20) },
      },
      {
        eventName: 'AgentOperatorUpdated',
        args: {
          agentId: '0x' + 'aa'.repeat(32),
          previousOperator: '0x' + '11'.repeat(20),
          newOperator: '0x' + '22'.repeat(20),
        },
      },
    ]);
  });

  it('decodes a log file and normalizes indexed bytes32 casing', () => {
    const agentId = '0x' + 'AB'.repeat(32);
    const topics = encodeEventTopics({
      abi,
      eventName: 'AgentOperatorUpdated',
      args: {
        agentId,
        previousOperator: '0x' + '33'.repeat(20),
        newOperator: '0x' + '44'.repeat(20),
      },
    });
    withLogFile({ topics, data: '0x' }, (path) => {
      const result = run([path]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        eventName: 'AgentOperatorUpdated',
        args: {
          agentId: agentId.toLowerCase(),
          previousOperator: '0x' + '33'.repeat(20),
          newOperator: '0x' + '44'.repeat(20),
        },
      });
    });
  });

  it('rejects unknown topics with exit code 1 and invalid logs with exit code 2', () => {
    withLogFile({ topics: ['0x' + 'ff'.repeat(32)], data: '0x' }, (path) => {
      const result = run([path]);
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/^Unsupported registry event topic:/);
    });
    for (const invalid of [
      [],
      {},
      { topics: [], data: '0x' },
      { topics: ['not-hex'], data: '0x' },
      { topics: ['0x' + '00'.repeat(32)], data: 'not-hex' },
    ]) {
      withLogFile(invalid, (path) => {
        const result = run([path]);
        expect(result.status).toBe(2);
        expect(result.stderr).toMatch(/^Invalid log: /);
      });
    }
    withLogFile('{invalid', (path) => {
      const result = run([path]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Unable to read log file:/);
    });
  });
});
