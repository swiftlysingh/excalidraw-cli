import { describe, expect, it } from 'vitest';
import {
  convertToSVG,
  createFlowchartFromDOT,
  createFlowchartFromJSON,
  generateExcalidraw,
  layoutGraph,
  parseDOT,
  parseDSL,
} from '../../src/index.js';
import type { ExcalidrawFile } from '../../src/index.js';
import { createBaseElement, resetIndexCounter } from '../../src/factory/index.js';
import { calculateTextDimensions } from '../../src/factory/text-factory.js';

type Box = { x: number; y: number; width: number; height: number };

/** Point at an arc-length fraction along a polyline, as Excalidraw places arrow labels. */
function pointAlong(points: Array<[number, number]>, fraction: number): [number, number] {
  const lengths = points
    .slice(1)
    .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let remaining = fraction * lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? remaining / lengths[i] : 0;
      return [
        points[i][0] + t * (points[i + 1][0] - points[i][0]),
        points[i][1] + t * (points[i + 1][1] - points[i][1]),
      ];
    }
    remaining -= lengths[i];
  }
  return points[0];
}

describe('editable flowchart generation', () => {
  it('fits and binds styled multiline labels alongside arrow bindings', async () => {
    const label = 'This label has more than thirty characters\nand a second line';
    const style = {
      fontSize: 28,
      fontFamily: 3,
      strokeColor: '#b42318',
      backgroundColor: '#b42318',
    };
    const file: ExcalidrawFile = JSON.parse(
      await createFlowchartFromJSON({
        nodes: [
          { id: 'a', label, type: 'rectangle', style },
          { id: 'text-a', label: 'Next', type: 'rectangle' },
        ],
        edges: [{ from: 'a', to: 'text-a' }],
      })
    );
    const shape = file.elements.find((element) => element.id === 'a')!;
    const text = file.elements.find(
      (element) => element.type === 'text' && element.containerId === shape.id
    )!;
    const arrow = file.elements.find((element) => element.type === 'arrow')!;

    expect(text).toMatchObject({
      containerId: 'a',
      text: label,
      fontSize: style.fontSize,
      fontFamily: style.fontFamily,
      strokeColor: '#1e1e1e',
    });
    expect(shape.strokeColor).toBe('#b42318');
    expect(shape.boundElements).toEqual([
      { id: arrow.id, type: 'arrow' },
      { id: text.id, type: 'text' },
    ]);
    expect(new Set(file.elements.map((element) => element.id)).size).toBe(file.elements.length);
    expect(text.x).toBeGreaterThanOrEqual(shape.x + 20);
    expect(text.y).toBeGreaterThanOrEqual(shape.y + 15);
    expect(text.x + text.width).toBeLessThanOrEqual(shape.x + shape.width - 20);
    expect(text.y + text.height).toBeLessThanOrEqual(shape.y + shape.height - 15);
  });

  it('sizes diamond and ellipse containers for Excalidraw bound text limits', async () => {
    const file: ExcalidrawFile = JSON.parse(
      await createFlowchartFromJSON({
        nodes: [
          { id: 'd', label: '0123456789', type: 'diamond' },
          { id: 'e', label: 'Initialize Process', type: 'ellipse' },
        ],
        edges: [{ from: 'e', to: 'd' }],
      })
    );
    const diamond = file.elements.find((element) => element.id === 'd')!;
    const diamondText = file.elements.find(
      (element) => element.type === 'text' && element.containerId === 'd'
    )!;
    const ellipse = file.elements.find((element) => element.id === 'e')!;
    const ellipseText = file.elements.find(
      (element) => element.type === 'text' && element.containerId === 'e'
    )!;

    expect(Math.round(diamond.width / 2) - 10).toBeGreaterThanOrEqual(diamondText.width);
    expect(Math.round(diamond.height / 2) - 10).toBeGreaterThanOrEqual(diamondText.height);
    expect(Math.round((ellipse.width / 2) * Math.SQRT2) - 10).toBeGreaterThanOrEqual(
      ellipseText.width
    );
    expect(Math.round((ellipse.height / 2) * Math.SQRT2) - 10).toBeGreaterThanOrEqual(
      ellipseText.height
    );
  });

  it('measures labels with the bundled font so wide glyphs fit without wrapping', async () => {
    const file: ExcalidrawFile = JSON.parse(
      await createFlowchartFromJSON({
        nodes: [{ id: 'w', label: 'W'.repeat(30), type: 'diamond', style: { fontSize: 28 } }],
        edges: [],
      })
    );
    const diamond = file.elements.find((element) => element.id === 'w')!;
    const text = file.elements.find((element) => element.type === 'text')!;

    // Excalifont "W" is about 0.79em; a flat 0.6em estimate gave 504px and the
    // label wrapped once Excalidraw measured it.
    expect(text.width).toBeGreaterThan(650);
    expect(Math.round(diamond.width / 2) - 10).toBeGreaterThanOrEqual(text.width);
    // Browsers draw a letter plus combining accent as the precomposed glyph.
    expect(calculateTextDimensions('Ύ'.repeat(12))).toEqual(
      calculateTextDimensions('Ύ'.repeat(12))
    );
  });

  it('draws elbow arrows and keeps edge labels in the space layout reserved', async () => {
    const cases = [
      {
        // ELK used to reserve label space beside the C -> F edge, so the
        // centered label landed on node E.
        dsl: [
          ...'ABCDEF'.split('').map((id) => `[${id}]`),
          '[A] -> [C]',
          '[A] -> [D]',
          '[B] -> "Test condition Test condition" -> [C]',
          '[B] -> [E]',
          '[B] -> "Test condition Test condition" -> [F]',
          '[C] -> "Test condition" -> [D]',
          '[C] -> [E]',
          '[C] -> "Test condition" -> [F]',
        ].join('\n'),
        labels: 4,
      },
      // ELK places self-loop labels beside the loop even when inline.
      {
        dsl: '[Start] -> [Check]\n[Check] -> "Try again" -> [Check]\n[Check] -> [Done]',
        labels: 1,
      },
    ];
    const overlap = (a: Box, b: Box) =>
      a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

    for (const { dsl, labels } of cases) {
      const file = generateExcalidraw(await layoutGraph(parseDSL(dsl)));
      const shapes = file.elements.filter((element) => element.type === 'rectangle');

      for (const arrow of file.elements) {
        if (arrow.type !== 'arrow') continue;
        expect(arrow).toMatchObject({ elbowed: true, roundness: null, fixedSegments: null });
        expect(
          arrow.points.every(
            ([x, y], i) => i === 0 || x === arrow.points[i - 1][0] || y === arrow.points[i - 1][1]
          )
        ).toBe(true);

        const label = file.elements.find(
          (element) => element.type === 'text' && element.containerId === arrow.id
        );
        if (!label || label.type !== 'text') continue;
        // Excalidraw re-derives the label center from labelPosition on edit;
        // ELK puts inline labels within a fraction of a pixel of the line.
        const [px, py] = pointAlong(arrow.points, label.labelPosition!);
        expect(label.x + label.width / 2).toBeCloseTo(arrow.x + px, 0);
        expect(label.y + label.height / 2).toBeCloseTo(arrow.y + py, 0);
        expect(shapes.filter((shape) => overlap(label, shape))).toEqual([]);
      }
      expect(
        file.elements.filter((element) => element.type === 'text' && element.labelPosition)
      ).toHaveLength(labels);
    }
  });

  it('binds only arrows that are emitted, and lists a self-loop once', async () => {
    const layout = await layoutGraph(parseDSL('[A] -> [A]\n[A] -> [B]'));
    layout.edges.push({ ...layout.edges[1], id: 'ghost', target: 'missing' });
    const file = generateExcalidraw(layout);
    const a = file.elements.find(
      (element) => element.type === 'rectangle' && element.id === layout.nodes[0].id
    )!;

    expect(a.boundElements!.map((bound) => bound.id)).toEqual([
      layout.edges[0].id,
      layout.edges[1].id,
      expect.stringMatching(/^text-/),
    ]);
  });

  it('keeps DOT label color readable when node color matches fillcolor', async () => {
    const file: ExcalidrawFile = JSON.parse(
      await createFlowchartFromDOT('digraph { a [color=red, fillcolor=red, style=filled]; }')
    );
    const shape = file.elements.find((element) => element.type === 'rectangle')!;
    const text = file.elements.find(
      (element) => element.type === 'text' && element.containerId === shape.id
    )!;

    expect(shape).toMatchObject({ strokeColor: 'red', backgroundColor: 'red' });
    expect(text.strokeColor).toBe('#1e1e1e');
  });

  it('orders scatter images behind shapes and keeps each scene’s indices independent', async () => {
    const nodes = Array.from({ length: 35 }, (_, i) => `[Node ${i}]`).join(' -> ');
    const layout = await layoutGraph(parseDSL(`@scatter assets/up.png count:2\n${nodes}`));
    resetIndexCounter();
    expect(createBaseElement('rectangle', 0, 0, 1, 1).index).toBe('a0');

    const file = generateExcalidraw(layout);
    const indices = file.elements.map((element) => element.index);

    expect(file.elements.slice(0, 3).map((element) => element.type)).toEqual([
      'image',
      'image',
      'rectangle',
    ]);
    expect(indices.length).toBeGreaterThan(62);
    expect(indices.slice(61, 63)).toEqual(['az', 'b00']);
    expect(indices.every((index, i) => i === 0 || indices[i - 1] < index)).toBe(true);
    expect(generateExcalidraw(layout).elements.map((element) => element.index)).toEqual(indices);
    expect(createBaseElement('rectangle', 0, 0, 1, 1).index).toBe('a1');
  });

  it('binds each arrow to its routed ELK endpoints, including image nodes', async () => {
    const layout = await layoutGraph(
      parseDSL(
        '[A] -> [B]\n[A] -> [C]\n[A] -> ![assets/up.png](40x40) -> [D]\n[D] -> ![assets/missing.png](40x40)'
      )
    );
    const file = generateExcalidraw(layout);
    const image = file.elements.find((element) => element.type === 'image')!;
    const missing = layout.nodes.find((node) => node.type === 'image' && node.id !== image.id)!;
    const source = layout.nodes.find((node) => node.label === 'A')!;
    const fanOut = [];

    for (const edge of layout.edges) {
      const arrow = file.elements.find(
        (element) => element.type === 'arrow' && element.id === edge.id
      );
      if (!arrow || arrow.type !== 'arrow') throw new Error(`Missing arrow ${edge.id}`);

      for (const [nodeId, point, binding] of [
        [edge.source, edge.sourcePoint, arrow.startBinding],
        [edge.target, edge.targetPoint, arrow.endBinding],
      ] as const) {
        if (nodeId === missing.id) {
          expect(binding).toBeNull();
          continue;
        }
        const node = layout.nodes.find((candidate) => candidate.id === nodeId)!;
        const x = Math.max(0, Math.min(1, (point.x - node.x) / node.width));
        const y = Math.max(0, Math.min(1, (point.y - node.y) / node.height));

        expect(binding).toMatchObject({ elementId: node.id, fixedPoint: [x, y] });
        if (node.id === source.id) fanOut.push(x);
      }
    }

    expect(image.boundElements).toEqual(
      layout.edges
        .filter((edge) => edge.source === image.id || edge.target === image.id)
        .map((edge) => ({ id: edge.id, type: 'arrow' }))
    );
    expect(image.boundElements).toHaveLength(2);
    expect(new Set(fanOut).size).toBe(3);
  });

  it('exposes DOT parsing and exports bound shape labels to SVG', async () => {
    const input = 'digraph { A [label="Editable label"] }';
    expect(parseDOT(input).nodes[0].label).toBe('Editable label');

    const file: ExcalidrawFile = JSON.parse(await createFlowchartFromDOT(input));
    const svg = await convertToSVG(file);
    expect(svg).toMatch(/>Editable label<\/text>/);
  });
});
