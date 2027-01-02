import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const docPath = join(repoRoot, 'docs', 'examples.md');
const doc = readFileSync(docPath, 'utf8');

const documentedScripts = [
  'examples/check-batch-receipt.cjs',
  'examples/inspect-testnet.cjs',
  'examples/preview-pruning.cjs',
  'examples/verify-inclusion.cjs',
];

const usageLines = [...doc.matchAll(/^Usage: node (examples\/[a-z0-9-]+\.cjs.*)$/gm)].map(
  ([, scriptLine]) => ({ line: `Usage: node ${scriptLine}`, scriptLine }),
);

describe('examples documentation', () => {
  beforeAll(() => {
    if (!existsSync(join(repoRoot, 'dist', 'index.js'))) {
      execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
        cwd: repoRoot,
        stdio: 'ignore',
      });
    }
  });

  it('lists existing example scripts and documents all of their usage lines', () => {
    const referenced = [...doc.matchAll(/`(examples\/[a-z0-9-]+\.cjs)`/g)].map(([, path]) => path);
    expect([...new Set(referenced)].sort()).toEqual(documentedScripts);
    for (const script of documentedScripts) {
      expect(existsSync(join(repoRoot, script))).toBe(true);
    }
    expect(usageLines.map(({ scriptLine }) => scriptLine.split(' ')[0]).sort()).toEqual(documentedScripts);
  });

  it.each([
    ['examples/preview-pruning.cjs'],
    ['examples/verify-inclusion.cjs'],
  ])('%s prints the documented usage for --help', (script) => {
    const usage = usageLines.find(({ scriptLine }) => scriptLine.startsWith(`${script} `));
    expect(usage).toBeDefined();
    const result = spawnSync(process.execPath, [join(repoRoot, script), '--help'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd().split('\n')[0]).toBe(usage!.line);
    expect(result.stderr).toBe('');
  });

  it('inspect-testnet prints the documented usage for --help', () => {
    const usage = usageLines.find(({ scriptLine }) => scriptLine.startsWith('examples/inspect-testnet.cjs '));
    expect(usage).toBeDefined();
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, 'examples/inspect-testnet.cjs'), '--help'],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(usage!.line);
    expect(result.stderr).toBe('');
  });

  it('check-batch-receipt prints the documented usage on an invalid argument count', () => {
    const usage = usageLines.find(({ scriptLine }) => scriptLine.startsWith('examples/check-batch-receipt.cjs '));
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, 'examples/check-batch-receipt.cjs'), 'only-one-argument'],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(result.status).toBe(2);
    expect(result.stderr.trim()).toBe(usage!.line);
  });
});
