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
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  const shippedEntries = Array.isArray(manifest.files) ? manifest.files : [];
  assert.ok(shippedEntries.length > 0, 'package.json must declare shipped files');
  // Pack the real published layout. dist is omitted on purpose: prepack must
  // build it, so a stale checkout build cannot hide a broken package script.
  for (const entry of [
    'package.json',
    ...shippedEntries.filter(entry => entry !== 'dist'),
    'README.md',
    'LICENSE',
    'tsconfig.json',
    '.gitignore',
    '.npmignore',
  ]) {
    if (existsSync(entry)) cpSync(entry, join(source, entry), { recursive: true });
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

  const { name, main, types } = manifest;
  const installedRoot = join(consumer, 'node_modules', name);
  for (const file of localFiles) {
    assert.ok(!existsSync(join(installedRoot, file)), `Local file shipped: ${file}`);
  }
  for (const entry of [main, types]) {
    assert.ok(existsSync(join(installedRoot, entry)), `Missing package entry: ${entry}`);
  }
  for (const entry of shippedEntries) {
    assert.ok(existsSync(join(installedRoot, entry)), `Missing shipped package entry: ${entry}`);
  }
  for (const file of ['README.md', 'LICENSE']) {
    assert.ok(existsSync(join(installedRoot, file)), `Missing package metadata: ${file}`);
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
