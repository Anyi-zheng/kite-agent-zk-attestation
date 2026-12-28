import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

const directory = fileURLToPath(new URL('../test-contracts/', import.meta.url));
// npm 在 Windows 上不展开通配符；显式发现同一组 EVM 文件，新增测试也能自动纳入。
const files = readdirSync(directory, { withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name.endsWith('.evm.mjs'))
  .map(entry => join(directory, entry.name))
  .sort();

if (files.length === 0) {
  console.error('No EVM contract test files found.');
  process.exitCode = 1;
} else {
  // Each file starts its own Solidity compiler and local EVM. Bound peak memory
  // without increasing Node's default parallelism on small machines.
  const args = process.argv.slice(2);
  if (!args.some(arg => arg === '--test-concurrency' || arg.startsWith('--test-concurrency='))) {
    const workers = Math.min(2, Math.max(1, availableParallelism() - 1));
    args.unshift(`--test-concurrency=${workers}`);
  }
  const result = spawnSync(process.execPath, ['--test', ...args, ...files], {
    stdio: 'inherit',
  });
  if (result.error) console.error('Unable to start contract tests:', result.error.message);
  // 测试失败、启动失败或进程被终止都不能让 npm/CI 误报成功。
  process.exitCode = result.status ?? 1;
}
