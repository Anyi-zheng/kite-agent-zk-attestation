import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const directory = fileURLToPath(new URL('../test-contracts/', import.meta.url));
// npm 在 Windows 上不展开通配符；显式发现同一组 EVM 文件，新增测试也能自动纳入。
let entries;
try {
  entries = readdirSync(directory, { withFileTypes: true });
} catch (error) {
  console.error('Unable to read contract test directory:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
const files = (entries ?? [])
  .filter(entry => entry.isFile() && entry.name.endsWith('.evm.mjs'))
  .map(entry => join(directory, entry.name))
  .sort();

if (entries === undefined) {
  // The read failure above already explains why no files can run.
} else if (files.length === 0) {
  console.error('No EVM contract test files found.');
  process.exitCode = 1;
} else {
  const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], {
    stdio: 'inherit',
  });
  if (result.error) console.error('Unable to start contract tests:', result.error.message);
  // 测试失败、启动失败或进程被终止都不能让 npm/CI 误报成功。
  process.exitCode = result.status ?? 1;
}
