import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExcalidrawFile } from '../../src/types/excalidraw.js';

const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JSON_FLOW = JSON.stringify({
  nodes: [
    { id: 'start', type: 'ellipse', label: 'Start' },
    { id: 'work', type: 'rectangle', label: 'Work' },
  ],
  edges: [{ from: 'start', to: 'work', label: 'go' }],
});

function svgSize(svg: string): { width: number; height: number } {
  const width = parseFloat(svg.match(/\bwidth="([^"]+)"/)?.[1] || '0');
  const height = parseFloat(svg.match(/\bheight="([^"]+)"/)?.[1] || '0');
  return { width, height };
}

function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('packed CLI', () => {
  let prefix = '';
  let work = '';
  let bin = '';

  beforeAll(() => {
    prefix = mkdtempSync(join(tmpdir(), 'excalidraw-cli-pack-'));
    work = mkdtempSync(join(tmpdir(), 'excalidraw-cli-e2e-'));
    // Do not rebuild dist here: other files spawn dist/cli.js in parallel, and
    // tsc rewriting those files mid-run makes create exit 1.
    if (!existsSync(join(PROJECT_ROOT, 'dist/cli.js'))) {
      throw new Error('dist/cli.js is missing; run npm run build before tests');
    }
    const tarball = execFileSync('npm', ['pack', '--pack-destination', prefix], {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
    }).trim();
    execFileSync('npm', ['install', '--prefix', prefix, join(prefix, tarball)], {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
    });
    bin = join(prefix, 'node_modules', '.bin', 'excalidraw-cli');
  }, 90000);

  afterAll(() => {
    rmSync(prefix, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  });

  function run(args: string[]): string {
    return execFileSync(bin, args, {
      cwd: work,
      encoding: 'utf8',
      timeout: 60000,
    });
  }

  function createDotScene(dot: string, name: string): ExcalidrawFile['elements'] {
    const file = `${name}.excalidraw`;
    run(['create', '--format', 'dot', '--inline', dot, '-o', file]);
    const scene: ExcalidrawFile = JSON.parse(readFileSync(join(work, file), 'utf8'));
    return scene.elements;
  }

  function dotNodes(elements: ExcalidrawFile['elements']) {
    return elements.flatMap((element) => {
      if (element.type !== 'text') return [];
      const shape = elements.find((candidate) => candidate.id === element.containerId);
      return shape && shape.type !== 'arrow' ? [{ label: element.text, shape }] : [];
    });
  }

  it.each([
    {
      name: 'mixed-endpoints',
      dot: 'digraph { A -> {B C}; {D E} -> F }',
      nodes: ['A', 'B', 'C', 'D', 'E', 'F'],
      edges: ['A->B', 'A->C', 'D->F', 'E->F'],
    },
    {
      name: 'group-to-group',
      dot: 'digraph { {A B} -> {C D} }',
      nodes: ['A', 'B', 'C', 'D'],
      edges: ['A->C', 'A->D', 'B->C', 'B->D'],
    },
  ])(
    'binds every arrow for DOT $name',
    ({ name, dot, nodes, edges }) => {
      const elements = createDotScene(dot, name);
      const labels = new Map(dotNodes(elements).map(({ label, shape }) => [shape.id, label]));

      expect([...labels.values()].sort()).toEqual(nodes);
      const connections = elements
        .filter((element) => element.type === 'arrow')
        .map((arrow) => {
          const source = labels.get(arrow.startBinding?.elementId ?? '');
          const target = labels.get(arrow.endBinding?.elementId ?? '');
          return `${source}->${target}`;
        });
      expect(connections.sort()).toEqual(edges);
    },
    60000
  );

  it('decodes DOT line breaks and literal backslashes in node and edge labels', () => {
    const elements = createDotScene(
      String.raw`digraph {
      A [label="NodeTop\nNodeLeft\lNodeRight\rNode\\nEnd"];
      A -> B [label="EdgeTop\nEdgeLeft\lEdgeRight\rEdge\\nEnd"];
    }`,
      'escaped-labels'
    );
    const arrow = elements.find((element) => element.type === 'arrow');
    expect(
      dotNodes(elements).find(({ shape }) => shape.id === arrow?.startBinding?.elementId)?.label
    ).toBe('NodeTop\nNodeLeft\nNodeRight\nNode\\nEnd');
    const edgeLabel = elements.find(
      (element) => element.type === 'text' && element.containerId === arrow?.id
    );
    expect(edgeLabel).toMatchObject({ text: 'EdgeTop\nEdgeLeft\nEdgeRight\nEdge\\nEnd' });

    run(['convert', 'escaped-labels.excalidraw', '--format', 'svg', '-o', 'escaped-labels.svg']);
    const svg = readFileSync(join(work, 'escaped-labels.svg'), 'utf8');
    expect(svg).toMatch(/<text\b[^>]*>NodeLeft<\/text>/);
    expect(svg).toMatch(/<text\b[^>]*>EdgeRight<\/text>/);
  }, 120000);

  it('applies DOT node and edge defaults with scoped and explicit overrides', () => {
    const elements = createDotScene(
      `digraph {
      node [shape=diamond];
      edge [style=dashed];
      A -> B;
      subgraph {
        node [shape=ellipse];
        edge [style=dotted];
        C -> D;
      }
      E [shape=box];
      E -> F [style=solid];
    }`,
      'scoped-defaults'
    );
    const nodeByLabel = new Map(dotNodes(elements).map(({ label, shape }) => [label, shape]));

    expect(['A', 'B', 'C', 'D', 'E', 'F'].map((label) => nodeByLabel.get(label)?.type)).toEqual([
      'diamond',
      'diamond',
      'ellipse',
      'ellipse',
      'rectangle',
      'diamond',
    ]);
    const arrows = elements.filter((element) => element.type === 'arrow');
    expect(
      ['A', 'C', 'E'].map(
        (label) =>
          arrows.find((arrow) => arrow.startBinding?.elementId === nodeByLabel.get(label)?.id)
            ?.strokeStyle
      )
    ).toEqual(['dashed', 'dotted', 'solid']);
  }, 60000);

  it('resolves node-name label defaults without decoding escaped names twice', () => {
    const elements = createDotScene(
      String.raw`digraph { node [label="\N"]; A -> B; C [label="\\N"]; }`,
      'node-name-labels'
    );
    expect(dotNodes(elements).map(({ label }) => label)).toEqual(['A', 'B', String.raw`\N`]);
  }, 60000);

  it('creates from DSL, JSON, and DOT then converts SVG/PNG with theme, background, padding, and embed-scene', () => {
    expect(run(['create', '--inline', '(Start) -> [Process]', '-o', 'dsl.excalidraw'])).toContain(
      'Created:'
    );
    expect(
      run(['create', '--format', 'json', '--inline', JSON_FLOW, '-o', 'json.excalidraw'])
    ).toContain('Created:');
    expect(
      run([
        'create',
        '--format',
        'dot',
        '--inline',
        'digraph { A [shape=ellipse]; B [shape=box]; A -> B; }',
        '-o',
        'dot.excalidraw',
      ])
    ).toContain('Created:');

    for (const scene of ['dsl', 'json', 'dot'] as const) {
      run(['convert', `${scene}.excalidraw`, '--format', 'png', '-o', `${scene}.png`]);
      const png = readFileSync(join(work, `${scene}.png`));
      expect(png.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
    }

    run(['convert', 'dsl.excalidraw', '--format', 'svg', '-o', 'dsl.svg']);
    run(['convert', 'dsl.excalidraw', '--format', 'svg', '--dark', '-o', 'dsl-dark.svg']);
    run([
      'convert',
      'dsl.excalidraw',
      '--format',
      'svg',
      '--no-export-background',
      '-o',
      'dsl-nobg.svg',
    ]);
    run(['convert', 'dsl.excalidraw', '--format', 'svg', '--padding', '50', '-o', 'dsl-pad.svg']);
    run(['convert', 'dsl.excalidraw', '--format', 'svg', '--embed-scene', '-o', 'dsl-embed.svg']);

    const defaultSvg = readFileSync(join(work, 'dsl.svg'), 'utf8');
    const darkSvg = readFileSync(join(work, 'dsl-dark.svg'), 'utf8');
    const nobgSvg = readFileSync(join(work, 'dsl-nobg.svg'), 'utf8');
    const paddedSvg = readFileSync(join(work, 'dsl-pad.svg'), 'utf8');
    const embedSvg = readFileSync(join(work, 'dsl-embed.svg'), 'utf8');

    expect(defaultSvg).toContain('<svg');
    expect(defaultSvg).toMatch(/<rect x="0" y="0"[^>]*fill="#ffffff"/);
    expect(darkSvg).not.toBe(defaultSvg);
    expect(darkSvg).toMatch(/<rect x="0" y="0"[^>]*fill="#121212"/);
    expect(darkSvg).not.toContain('filter="invert');
    expect(nobgSvg).not.toMatch(/<rect x="0" y="0"[^>]*fill="#ffffff"/);
    expect(svgSize(paddedSvg).width).toBeGreaterThan(svgSize(defaultSvg).width);
    expect(embedSvg).toMatch(/payload-type|payload-start/);

    run(['convert', 'dsl.excalidraw', '--format', 'png', '--dark', '-o', 'dsl-dark.png']);
    const darkPng = readFileSync(join(work, 'dsl-dark.png'));
    expect(darkPng.subarray(0, 4).equals(PNG_MAGIC)).toBe(true);
    // Font-measured text gives fractional SVG sizes. PNG export rounds the
    // width and scales the height to match.
    const darkSize = svgSize(darkSvg);
    const width = Math.round(darkSize.width);
    expect(pngSize(darkPng)).toEqual({
      width,
      height: Math.round((darkSize.height * width) / darkSize.width),
    });
  }, 120000);
});
