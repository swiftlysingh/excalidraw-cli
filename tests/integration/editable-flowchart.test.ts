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

describe('editable flowchart generation', () => {
  it('fits and binds styled multiline labels alongside arrow bindings', async () => {
    const label = 'This label has more than thirty characters\nand a second line';
    const style = { fontSize: 28, fontFamily: 3, strokeColor: '#b42318', backgroundColor: '#b42318' };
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
