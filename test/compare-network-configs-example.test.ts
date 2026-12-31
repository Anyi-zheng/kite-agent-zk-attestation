import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/compare-network-configs.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const testnet = {
  name: 'Kite Testnet',
  chainId: 2368,
  rpcUrl: 'https://rpc-testnet.gokite.ai',
  contractAddress: '0x89c57532A1553FBe98a008fe3960098f9E7C0572',
  facilitatorUrl: 'https://facilitator-testnet.gokite.ai',
};

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function withConfigFiles(left: unknown, right: unknown, fn: (leftPath: string, rightPath: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'kite-network-config-compare-'));
  try {
    const leftPath = join(dir, 'left.json');
    const rightPath = join(dir, 'right.json');
    writeFileSync(leftPath, typeof left === 'string' ? left : JSON.stringify(left));
    writeFileSync(rightPath, typeof right === 'string' ? right : JSON.stringify(right));
    fn(leftPath, rightPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('network config comparison CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects invalid arguments without reading files', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/compare-network-configs\.cjs/);
    expect(help.stderr).toBe('');

    const oneFile = run(['only.json']);
    expect(oneFile.status).toBe(2);
    expect(oneFile.stderr).toMatch(/^Usage: node examples\/compare-network-configs\.cjs/);

    const badFlag = run(['--unknown']);
    expect(badFlag.status).toBe(2);

    const extra = run(['a.json', 'b.json', 'c.json']);
    expect(extra.status).toBe(2);
  });

  it('compares the bundled Testnet and Mainnet presets', () => {
    const result = run([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('');
    expect(JSON.parse(result.stdout)).toEqual({
      equal: false,
      differences: [
        { field: 'name', left: 'Kite Testnet', right: 'Kite Mainnet' },
        { field: 'chainId', left: 2368, right: 2366 },
        { field: 'rpcUrl', left: 'https://rpc-testnet.gokite.ai', right: 'https://rpc.gokite.ai' },
        {
          field: 'contractAddress',
          left: '0x89c57532A1553FBe98a008fe3960098f9E7C0572',
          right: '0x2A1553fbe98a008fe3960098f9e7c057289C5753',
        },
        {
          field: 'facilitatorUrl',
          left: 'https://facilitator-testnet.gokite.ai',
          right: 'https://facilitator.gokite.ai',
        },
      ],
    });
  });

  it('treats lowercase and checksummed forms of the same contract address as equal', () => {
    withConfigFiles(
      testnet,
      { ...testnet, contractAddress: testnet.contractAddress.toLowerCase() },
      (left, right) => {
        const result = run([left, right]);
        expect(result.status).toBe(0);
        expect(result.stderr).toBe('');
        expect(JSON.parse(result.stdout)).toEqual({ equal: true, differences: [] });
      },
    );
  });

  it('reports only the changed fields between two custom configs', () => {
    withConfigFiles(
      testnet,
      { ...testnet, rpcUrl: 'https://rpc-alt.gokite.ai', chainId: 9999 },
      (left, right) => {
        const result = run([left, right]);
        expect(result.status).toBe(1);
        expect(result.stderr).toBe('');
        expect(JSON.parse(result.stdout)).toEqual({
          equal: false,
          differences: [
            { field: 'chainId', left: 2368, right: 9999 },
            { field: 'rpcUrl', left: 'https://rpc-testnet.gokite.ai', right: 'https://rpc-alt.gokite.ai' },
          ],
        });
      },
    );
  });

  it('rejects unreadable or malformed JSON files with exit code 2', () => {
    withConfigFiles('{not json', testnet, (left, right) => {
      const result = run([left, right]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Invalid network config: Unable to read network config:/);
      expect(result.stdout).toBe('');
    });

    const dir = mkdtempSync(join(tmpdir(), 'kite-network-config-compare-'));
    try {
      const missing = run([join(dir, 'missing.json'), join(dir, 'also-missing.json')]);
      expect(missing.status).toBe(2);
      expect(missing.stderr).toMatch(/^Invalid network config: Unable to read network config:/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.each([
    ['non-object config', []],
    ['unknown field', { ...testnet, extra: true }],
    ['empty name', { ...testnet, name: '  ' }],
    ['zero chain ID', { ...testnet, chainId: 0 }],
    ['mixed-case invalid checksum', { ...testnet, contractAddress: '0x89c57532a1553FBe98a008fe3960098f9E7C0572' }],
    ['zero contract address', { ...testnet, contractAddress: '0x' + '00'.repeat(20) }],
    ['invalid RPC URL', { ...testnet, rpcUrl: 'not-a-url' }],
    ['credentials in facilitator URL', { ...testnet, facilitatorUrl: 'https://user:pass@facilitator.gokite.ai' }],
  ] as const)('rejects %s with exit code 2', (_label, config) => {
    withConfigFiles(config, testnet, (left, right) => {
      const result = run([left, right]);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Invalid network config:/);
      expect(result.stdout).toBe('');
    });
  });
});
