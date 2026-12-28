import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// README documents this lockfile invariant so `npm ci` succeeds on Linux and
// Windows runners where the Darwin-only watcher cannot be installed.
const lockfile = JSON.parse(
  readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')
) as { packages: Record<string, { optional?: boolean; version?: string; optionalDependencies?: Record<string, string> }> };
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

describe('package-lock optional fsevents metadata', () => {
  it('keeps Ganache\'s bundled fsevents watcher optional', () => {
    const bundled = lockfile.packages['node_modules/ganache/node_modules/fsevents'];
    expect(bundled).toBeDefined();
    expect(bundled.version).toBe('2.3.2');
    expect(bundled.optional).toBe(true);

    const parent = lockfile.packages['node_modules/ganache/node_modules/chokidar'];
    expect(parent.optionalDependencies?.fsevents).toBe('~2.3.2');
  });

  it('keeps the top-level fsevents install optional as well', () => {
    const watcher = lockfile.packages['node_modules/fsevents'];
    expect(watcher).toBeDefined();
    expect(watcher.optional).toBe(true);
  });

  it('keeps the README warning to preserve the optional marker', () => {
    expect(readme).toContain('Preserve this optional marker when regenerating the bundled dependency metadata.');
  });
});
