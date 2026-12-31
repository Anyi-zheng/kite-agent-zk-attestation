import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../examples/proof-timestamp-metadata.cjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function run(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

describe('proof timestamp metadata example CLI', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('prints usage for help and rejects unknown arguments', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/^Usage: node examples\/proof-timestamp-metadata\.cjs/);
    expect(help.stderr).toBe('');

    const bad = run(['--unexpected']);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/^Usage: node examples\/proof-timestamp-metadata\.cjs/);
  });

  it('shows timestamps do not affect digest, public inputs, metrics or commitment', () => {
    const result = run([]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('Attestation digest: 0x');
    expect(result.stdout).toContain('Batch commitment:   0x');
    expect(result.stdout).toContain('Timestamps differ but digest, public inputs and commitment stay unchanged');
    expect(result.stdout).toContain('Changing zkProof or computationEpoch changes the batch commitment');
  });
});
