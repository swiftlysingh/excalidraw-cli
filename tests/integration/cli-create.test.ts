import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI_PATH = join(PROJECT_ROOT, 'dist', 'cli.js');
const PACKAGE_VERSION = (
  JSON.parse(readFileSync(join(PROJECT_ROOT, 'package.json'), 'utf8')) as { version: string }
).version;

function runCLI(args: string[]) {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
  });

  if (result.error) throw result.error;
  return result;
}

function nodePositions(output: string): Array<{ x: number; y: number }> {
  const file = JSON.parse(output);
  return file.elements
    .filter((element: { type: string }) => element.type === 'rectangle')
    .map((element: { x: number; y: number }) => ({ x: element.x, y: element.y }));
}

describe('CLI create options', () => {
  it('reports the package version', () => {
    const result = runCLI(['--version']);

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(PACKAGE_VERSION);
  });

  it('keeps verbose diagnostics off stdout when writing JSON there', () => {
    const result = runCLI(['create', '--inline', '[A]', '--verbose', '-o', '-']);

    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ type: 'excalidraw' });
    expect(result.stderr).toContain('Parsed 1 nodes and 0 edges');
    expect(result.stderr).toContain('Layout complete.');
  });

  it.each(['200', '0xC8', '200.0', '+200'])('accepts --spacing %s over input spacing', (spacing) => {
    const inline = '@spacing 200\n[A] -> [B]\n[A] -> [C]';
    const inputSpacing = runCLI(['create', '--inline', inline, '--output', '-']);
    const sameExplicitSpacing = runCLI([
      'create',
      '--inline',
      inline,
      '--spacing',
      spacing,
      '--output',
      '-',
    ]);
    const overriddenSpacing = runCLI([
      'create',
      '--inline',
      inline,
      '--spacing',
      '10',
      '--output',
      '-',
    ]);

    expect(inputSpacing.status, inputSpacing.stderr).toBe(0);
    expect(sameExplicitSpacing.status, sameExplicitSpacing.stderr).toBe(0);
    expect(overriddenSpacing.status, overriddenSpacing.stderr).toBe(0);
    expect(nodePositions(inputSpacing.stdout)).toEqual(nodePositions(sameExplicitSpacing.stdout));
    expect(nodePositions(inputSpacing.stdout)).not.toEqual(nodePositions(overriddenSpacing.stdout));
  });

  it('creates undirected DOT edges without arrowheads', () => {
    const result = runCLI([
      'create',
      '--inline',
      'graph { A -- B }',
      '--format',
      'dot',
      '--output',
      '-',
    ]);
    const file = JSON.parse(result.stdout);
    const arrow = file.elements.find((element: { type: string }) => element.type === 'arrow');

    expect(result.status).toBe(0);
    expect(arrow).toMatchObject({ startArrowhead: null, endArrowhead: null });
  });

  it('rejects incomplete DSL without generating output', () => {
    const result = runCLI(['create', '--inline', '[A] -> [B', '--output', '-']);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Unterminated');
  });

  it.each([
    [['create', '--inline', '[A]', '--format', 'yaml'], '--format must be'],
    [['parse', 'package.json', '--format', 'yaml'], '--format must be'],
    [['create', '--inline', '[A]', '--direction', 'sideways'], '--direction must be'],
    [['create', '--inline', '[A]', '--spacing', '   '], '--spacing must be'],
    [['create', '--inline', '[A]', '--spacing', '12px'], '--spacing must be'],
    [['create', '--inline', '[A]', '--spacing', '-1'], '--spacing must be'],
    [['create', '--inline', '[A]', '--spacing', '1e3'], '--spacing must be'],
  ])('rejects invalid options: %j', (args, message) => {
    const result = runCLI(args);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(message);
  });

  it.each(['png', 'svg'] as const)(
    'rejects create -o *.%s instead of writing JSON into an image path',
    (ext) => {
      const tmpDir = join(PROJECT_ROOT, 'tests', 'tmp');
      mkdirSync(tmpDir, { recursive: true });
      const output = join(tmpDir, `create-image-trap.${ext}`);
      if (existsSync(output)) {
        unlinkSync(output);
      }

      const result = runCLI(['create', '--inline', '[A] -> [B]', '--output', output]);

      expect(result.status).toBe(1);
      expect(result.stdout).toBe('');
      expect(result.stderr).toContain(`create writes Excalidraw JSON, not ${ext.toUpperCase()}`);
      expect(result.stderr).toContain(`convert --format ${ext}`);
      expect(existsSync(output)).toBe(false);
    }
  );

  describe('input format detection', () => {
    const dir = mkdtempSync(join(tmpdir(), 'excalidraw-cli-format-'));
    const inputs = {
      'graph.json': '{"nodes":[{"id":"a","label":"A"}],"edges":[]}',
      'graph.dot': 'digraph { a -> b }',
      'graph.gv': 'digraph { a -> b }',
      'graph.txt': '[A] -> [B]',
    };
    for (const [name, body] of Object.entries(inputs)) writeFileSync(join(dir, name), body);

    it.each(Object.keys(inputs))('create and parse both detect the format of %s', (name) => {
      const path = join(dir, name);
      expect(runCLI(['create', path, '-o', '-']).status).toBe(0);
      expect(runCLI(['parse', path]).status).toBe(0);
    });

    it.each([
      ['create', ['-o', '-']],
      ['parse', []],
    ])('%s lets an explicit --format override the extension', (command, extra) => {
      const path = join(dir, 'dsl-in-dot.dot');
      writeFileSync(path, '[A] -> [B]');
      expect(runCLI([command, path, ...extra]).status).toBe(1);
      expect(runCLI([command, path, ...extra, '--format', 'dsl']).status).toBe(0);
    });
  });
});
