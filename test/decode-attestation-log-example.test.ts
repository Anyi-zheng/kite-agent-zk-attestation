import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { encodeAbiParameters, encodeEventTopics, getAddress, parseAbi } from 'viem';

const script = fileURLToPath(new URL('../examples/decode-attestation-log.cjs', import.meta.url));
const event = parseAbi([
  'event AttestationAnchored(bytes32 indexed attestationHash, bytes32 indexed agentId, bytes32 stateHash, uint256 computationEpoch, address indexed attestor, bytes32 x402ReceiptHash)',
])[0];

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function createLog() {
  const values = {
    attestationHash: '0x' + 'a1'.repeat(32),
    agentId: '0x' + 'b2'.repeat(32),
    stateHash: '0x' + 'c3'.repeat(32),
    computationEpoch: 9007199254740993n,
    attestor: '0x' + 'd4'.repeat(20),
    x402ReceiptHash: '0x' + 'e5'.repeat(32),
  };
  const topics = encodeEventTopics({
    abi: [event],
    eventName: 'AttestationAnchored',
    args: {
      attestationHash: values.attestationHash,
      agentId: values.agentId,
      attestor: values.attestor,
    },
  });
  const data = encodeAbiParameters(
    event.inputs.filter((input) => !input.indexed),
    [values.stateHash, values.computationEpoch, values.x402ReceiptHash],
  );
  return { values, log: { topics, data, blockNumber: '0x10', transactionHash: '0x' + '99'.repeat(32) } };
}

describe('decode-attestation-log example CLI', () => {
  it('prints usage for help and rejects bad arguments', () => {
    for (const flag of ['-h', '--help']) {
      const result = run([flag]);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/^Usage: node examples\/decode-attestation-log\.cjs/);
      expect(result.stderr).toBe('');
    }
    for (const args of [['--unknown'], [''], ['a.json', 'b.json'], ['-log.json']]) {
      const result = run(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Usage: node examples\/decode-attestation-log\.cjs/);
      expect(result.stdout).toBe('');
    }
  });

  it('decodes the deterministic sample log without a file argument', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      event: 'AttestationAnchored',
      attestationHash: '0x' + 'aa'.repeat(32),
      agentId: '0x' + '11'.repeat(32),
      stateHash: '0x' + '22'.repeat(32),
      computationEpoch: '42',
      attestor: '0x' + '33'.repeat(20),
      x402ReceiptHash: '0x' + '44'.repeat(32),
    });
  });

  it('decodes a saved log file with a uint256 epoch above the safe integer range', () => {
    const directory = mkdtempSync(join(tmpdir(), 'kite-decode-log-'));
    try {
      const { values, log } = createLog();
      const file = join(directory, 'log.json');
      writeFileSync(file, JSON.stringify(log), 'utf8');
      const result = run([file]);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      expect(JSON.parse(result.stdout)).toEqual({
        event: 'AttestationAnchored',
        attestationHash: values.attestationHash,
        agentId: values.agentId,
        stateHash: values.stateHash,
        computationEpoch: values.computationEpoch.toString(10),
        attestor: getAddress(values.attestor),
        x402ReceiptHash: values.x402ReceiptHash,
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('reports unreadable or malformed JSON as a read error', () => {
    const directory = mkdtempSync(join(tmpdir(), 'kite-decode-log-'));
    try {
      const invalid = join(directory, 'invalid.json');
      writeFileSync(invalid, '{', 'utf8');
      for (const file of [join(directory, 'missing.json'), invalid]) {
        const result = run([file]);
        expect(result.status).toBe(2);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/^Unable to read log:/);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rejects valid JSON that is not a matching AttestationAnchored log', () => {
    const directory = mkdtempSync(join(tmpdir(), 'kite-decode-log-'));
    try {
      const { log } = createLog();
      const malformed = join(directory, 'malformed.json');
      writeFileSync(malformed, JSON.stringify({ ...log, data: '0x1234' }), 'utf8');
      const tampered = join(directory, 'tampered.json');
      writeFileSync(tampered, JSON.stringify({
        ...log,
        topics: ['0x' + 'ff'.repeat(32), ...log.topics.slice(1)],
      }), 'utf8');
      for (const file of [malformed, tampered]) {
        const result = run([file]);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        expect(result.stderr).toMatch(/^Invalid attestation log:/);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
