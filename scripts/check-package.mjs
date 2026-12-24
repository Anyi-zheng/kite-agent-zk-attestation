import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const npm = process.env.npm_execpath;
assert.ok(npm, 'Run this check with npm run test:package');

function run(cwd, ...args) {
  execFileSync(process.execPath, args, { cwd, stdio: 'inherit' });
}

// The build can resolve the checkout's dependencies, but never inherit its dist/.
const source = mkdtempSync(resolve('.pack-source-'));
const consumer = mkdtempSync(join(tmpdir(), 'kite-consumer-'));
try {
  for (const file of ['package.json', 'tsconfig.json', 'src', '.gitignore', '.npmignore']) {
    if (existsSync(file)) cpSync(file, join(source, file), { recursive: true });
  }
  // The README creates preview.json beside package.json. Local reports and
  // environment overrides must stay out of the installed SDK.
  const localFiles = ['preview.json', '.env.local'];
  for (const file of localFiles) writeFileSync(join(source, file), 'synthetic fixture');
  run(source, npm, 'pack', '--offline', '--silent', '--pack-destination', consumer);
  const archive = readdirSync(consumer).find(file => file.endsWith('.tgz'));
  assert.ok(archive, 'npm pack did not produce a tarball');

  // Reuse the locked dependency versions cached by npm ci. Install scripts must
  // not be able to repair a tarball that shipped without its build output.
  writeFileSync(join(consumer, 'package.json'), '{"private":true}');
  cpSync('package-lock.json', join(consumer, 'package-lock.json'));
  run(consumer, npm, 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    '--no-save', join(consumer, archive));

  const { name, main, types } = JSON.parse(readFileSync('package.json', 'utf8'));
  for (const file of localFiles) {
    assert.ok(!existsSync(join(consumer, 'node_modules', name, file)), `Local file shipped: ${file}`);
  }
  for (const entry of [main, types]) {
    assert.ok(existsSync(join(consumer, 'node_modules', name, entry)), `Missing package entry: ${entry}`);
  }

  writeFileSync(join(consumer, 'check.ts'), `
    import { AgentStateTree } from '@kiteai/agent-zk-attestation';
    const tree = new AgentStateTree();
    const count: number = tree.getLeafCount();
    // @ts-expect-error A digest must not silently become any.
    const invalid: number = tree.getRoot();
    if (count !== 0 || tree.getRoot() !== '0x' + '0'.repeat(64)) throw new Error('Unexpected empty tree');
  `);
  run(consumer, resolve('node_modules/typescript/bin/tsc'), '--strict', '--skipLibCheck',
    '--target', 'ES2022', '--module', 'NodeNext', 'check.ts');
  run(consumer, 'check.js');
  console.log('Installed package passed TypeScript and runtime checks.');
} finally {
  rmSync(source, { recursive: true, force: true });
  rmSync(consumer, { recursive: true, force: true });
}
