import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * CLI tests spawn dist/cli.js. Build once before any test file starts, so they
 * never run a stale build and never race a rebuild that rewrites dist mid-run.
 */
export default function buildDist(): void {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '-p', join(PROJECT_ROOT, 'tsconfig.json')], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
  });
}
