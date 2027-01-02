import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const runner = new URL('../scripts/run-contract-tests.mjs', import.meta.url).href;

describe('EVM test worker limits', () => {
  it.each([
    { cores: 32, args: [], expected: ['--test-concurrency=2'] },
    { cores: 2, args: [], expected: ['--test-concurrency=1'] },
    { cores: 1, args: [], expected: ['--test-concurrency=1'] },
    { cores: 32, args: ['--test-concurrency=4'], expected: ['--test-concurrency=4'] },
    { cores: 32, args: ['--test-concurrency', '3'], expected: ['--test-concurrency', '3'] },
  ])('bounds default workers on $cores cores and respects $args', ({ cores, args, expected }) => {
    // Probe the child arguments in an isolated process, without launching any chains.
    const probe = `
      import os from 'node:os';
      import child from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      os.availableParallelism = () => ${cores};
      child.spawnSync = (_, command) => {
        console.log(JSON.stringify(command));
        return { status: 0 };
      };
      syncBuiltinESMExports();
      process.argv = ['node', 'runner', ...${JSON.stringify(args)}];
      await import(${JSON.stringify(runner)});
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    const command: string[] = JSON.parse(result.stdout);
    expect(command.slice(0, command.findIndex(arg => arg.endsWith('.evm.mjs')))).toEqual(['--test', ...expected]);
  });
});
