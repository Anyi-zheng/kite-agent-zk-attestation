import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const docsDir = resolve(root, 'docs');

function markdownFiles(): string[] {
  const docs = readdirSync(docsDir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => resolve(docsDir, name));
  return [resolve(root, 'README.md'), ...docs];
}

function relativeLinks(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const links: string[] = [];
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = match[1].trim();
    const target = (raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw).split(/\s+/)[0];
    if (!target || /^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
    const path = target.split('#')[0];
    if (path) links.push(path);
  }
  return links;
}

describe('relative Markdown links', () => {
  it('resolves every relative link in README and shipped docs pages', () => {
    const files = markdownFiles();
    expect(files.length).toBeGreaterThan(1);

    const missing: string[] = [];
    let checked = 0;
    for (const file of files) {
      for (const link of relativeLinks(file)) {
        checked++;
        const target = resolve(dirname(file), link);
        if (!existsSync(target)) missing.push(`${file.slice(root.length)} -> ${link}`);
      }
    }

    expect(checked).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});
