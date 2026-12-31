import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Shared ESLint instance rooted at the repository so the tests exercise the
 * project's real flat config (TypeScript parser + @typescript-eslint rules).
 */
const linter = new ESLint({ cwd: fileURLToPath(new URL('../', import.meta.url)) });

/**
 * Lint a snippet as if it lived at `src/lint-probe.ts` and return the single
 * result produced for that virtual file.
 *
 * Using in-memory source lets us verify that the configured rules actually
 * report problems without committing intentionally broken code under `src/`.
 */
async function lint(source: string) {
  const results = await linter.lintText(source, { filePath: 'src/lint-probe.ts' });
  expect(results).toHaveLength(1);
  return results[0];
}

/**
 * Guards the lint entrypoint itself: valid TypeScript must pass, while the
 * rules we rely on (unused vars, explicit `any`) must still fail loudly.
 */
describe('configured TypeScript lint entrypoint', () => {
  it('parses and accepts valid TypeScript source', async () => {
    const result = await lint('export const count: number = 1;\n');
    expect(result.messages).toEqual([]);
  });

  it('rejects an unused local variable', async () => {
    const result = await lint('const unusedCount: number = 1;\nexport const count = 2;\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-unused-vars', severity: 2,
    }));
  });

  it('rejects an explicit any', async () => {
    const result = await lint('export function echo(value: any) { return value; }\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-explicit-any', severity: 2,
    }));
  });

  it('preserves deliberately unused compatibility parameters', async () => {
    const result = await lint('export function legacy(_unused = 4) { return 1; }\n');
    expect(result.messages).toEqual([]);
  });

  it('still rejects unused arguments without the explicit prefix', async () => {
    const result = await lint('export function legacy(unused = 4) { return 1; }\n');
    expect(result.messages).toContainEqual(expect.objectContaining({
      ruleId: '@typescript-eslint/no-unused-vars', severity: 2,
    }));
  });
});
