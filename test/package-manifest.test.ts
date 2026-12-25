import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  files?: string[];
  main?: string;
  types?: string;
};

describe('package manifest shipped files', () => {
  it('declares the build output and documented directories', () => {
    expect(manifest.files).toEqual(expect.arrayContaining([
      'dist',
      'src',
      'contracts',
      'docs',
      'assets',
      'examples',
    ]));
  });

  it('has every non-build shipped path in the repository', () => {
    expect(Array.isArray(manifest.files)).toBe(true);
    for (const entry of manifest.files ?? []) {
      if (entry === 'dist') continue;
      expect(existsSync(join(root, entry)), `${entry} should exist`).toBe(true);
    }
  });

  it('points main and types into the declared build output', () => {
    for (const entry of [manifest.main, manifest.types]) {
      expect(typeof entry).toBe('string');
      expect(entry?.startsWith('dist/')).toBe(true);
    }
  });

  it('ships README and license metadata', () => {
    for (const file of ['README.md', 'LICENSE']) {
      expect(existsSync(join(root, file)), `${file} should exist`).toBe(true);
    }
  });
});
