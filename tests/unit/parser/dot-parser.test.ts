import { describe, it, expect } from 'vitest';
import { parseDOT } from '../../../src/parser/dot-parser.js';

describe('DOT Parser', () => {
  describe('grouped targets, escapes, and defaults', () => {
    it.each([
      ['digraph { A -> {B C}; {D E} -> F }', ['A>B', 'A>C', 'D>F', 'E>F']],
      ['digraph { A -> {B C} -> {D E} }', ['A>B', 'A>C', 'B>D', 'B>E', 'C>D', 'C>E']],
      ['graph { {A B} -- C }', ['A>C', 'B>C']],
    ])('expands grouped edge targets in %s', (dot, expected) => {
      const result = parseDOT(dot);
      const labels = new Map(result.nodes.map((node) => [node.id, node.label]));
      expect(
        result.edges.map((edge) => `${labels.get(edge.source)}>${labels.get(edge.target)}`).sort()
      ).toEqual(expected);
      expect(result.nodes.map((node) => node.label).sort()).toEqual(
        [...new Set(expected.flatMap((pair) => pair.split('>')))].sort()
      );
      if (dot.startsWith('graph')) {
        expect(result.edges.every((edge) => edge.style?.endArrowhead === null)).toBe(true);
      }
    });

    it.each([
      [String.raw`one\ntwo`, 'one\ntwo'],
      [String.raw`one\ltwo\r`, 'one\ntwo'],
      [String.raw`one\l\l`, 'one\n'],
      [String.raw`literal\\n`, 'literal\\n'],
    ])('decodes node and edge labels once: %s', (escaped, expected) => {
      const result = parseDOT(`digraph { A [label="${escaped}"]; A -> B [label="${escaped}"] }`);
      expect(result.nodes[0].label).toBe(expected);
      expect(result.edges[0].label).toBe(expected);
    });

    it('applies defaults to explicit and implicit nodes and edges', () => {
      const result = parseDOT(String.raw`digraph {
        node [shape=diamond, fillcolor=lightblue, label="one\ntwo"];
        edge [style=dashed, color=red, label="yes\nno"];
        A; A -> B;
      }`);
      expect(result.nodes).toHaveLength(2);
      expect(
        result.nodes.every(
          (node) =>
            node.type === 'diamond' &&
            node.label === 'one\ntwo' &&
            node.style?.backgroundColor === 'lightblue'
        )
      ).toBe(true);
      expect(result.edges[0]).toMatchObject({
        label: 'yes\nno',
        style: { strokeStyle: 'dashed', strokeColor: 'red' },
      });
    });

    it('preserves HTML labels without decoding their backslashes', () => {
      const result = parseDOT(
        String.raw`digraph { A [label=<one\ntwo>]; A -> B [label=<yes\nno>] }`
      );
      expect(result.nodes[0].label).toBe(String.raw`<one\ntwo>`);
      expect(result.edges[0].label).toBe(String.raw`<yes\nno>`);
    });

    it('resolves node-name escapes after applying defaults and explicit labels', () => {
      const result = parseDOT(String.raw`digraph {
        node [label="name: \N"];
        A -> B;
        B [label="\N\nexplicit"];
        C [label="\\N"];
      }`);
      expect(result.nodes.map((node) => node.label)).toEqual([
        'name: A',
        'B\nexplicit',
        String.raw`\N`,
      ]);
    });

    it('keeps escaped node-name defaults and HTML labels literal', () => {
      const result = parseDOT(String.raw`digraph {
        node [label="\\N"]; A -> B;
        C [label=<\N>];
      }`);
      expect(result.nodes.map((node) => node.label)).toEqual([
        String.raw`\N`,
        String.raw`\N`,
        String.raw`<\N>`,
      ]);
    });

    it('keeps named subgraph defaults when the subgraph is reopened', () => {
      const result = parseDOT(`digraph {
        subgraph cluster_0 { node [shape=diamond]; A; }
        node [shape=ellipse];
        subgraph cluster_0 { B; }
        C;
      }`);
      expect(result.nodes.map((node) => [node.label, node.type])).toEqual([
        ['A', 'diamond'],
        ['B', 'diamond'],
        ['C', 'ellipse'],
      ]);
    });

    it('captures defaults at creation and merges later explicit attributes', () => {
      const result = parseDOT(`digraph {
        A; node [shape=diamond, fillcolor=blue]; B -> C;
        node [shape=ellipse]; D; B [color=red];
        edge [style=dashed]; A -> B;
        edge [style=dotted]; C -> D [style=solid]; D -> A;
      }`);
      const nodes = new Map(result.nodes.map((node) => [node.label, node]));
      expect(nodes.get('A')?.type).toBe('rectangle');
      expect(nodes.get('B')).toMatchObject({
        type: 'diamond',
        style: { backgroundColor: 'blue', strokeColor: 'red' },
      });
      expect(nodes.get('C')?.type).toBe('diamond');
      expect(nodes.get('D')?.type).toBe('ellipse');
      expect(result.edges.map((edge) => edge.style?.strokeStyle)).toEqual([
        undefined,
        'dashed',
        undefined,
        'dotted',
      ]);
    });

    it('inherits subgraph defaults without leaking them to the parent or siblings', () => {
      const result = parseDOT(`digraph {
        node [shape=diamond]; edge [style=dashed];
        subgraph cluster_0 {
          node [shape=ellipse]; A -> B;
          subgraph cluster_1 { edge [style=dotted]; B -> C; }
        }
        subgraph cluster_2 { D -> E; }
        F -> A [style=solid];
      }`);
      expect(result.nodes.map((node) => [node.label, node.type])).toEqual([
        ['A', 'ellipse'],
        ['B', 'ellipse'],
        ['C', 'ellipse'],
        ['D', 'diamond'],
        ['E', 'diamond'],
        ['F', 'diamond'],
      ]);
      expect(result.edges.map((edge) => edge.style?.strokeStyle)).toEqual([
        'dashed',
        'dotted',
        'dashed',
        undefined,
      ]);
    });

    it('reads through to current parent defaults and scopes subgraph names to their parent', () => {
      const result = parseDOT(`digraph {
        node [shape=box]; edge [style=dashed];
        subgraph s { A -> B; }
        node [shape=ellipse]; edge [style=solid];
        subgraph s { C -> D; }
        subgraph a { subgraph x { node [shape=diamond]; } }
        subgraph b { subgraph x { E; } }
      }`);
      expect(result.nodes.map((node) => [node.label, node.type])).toEqual([
        ['A', 'rectangle'],
        ['B', 'rectangle'],
        ['C', 'ellipse'],
        ['D', 'ellipse'],
        ['E', 'ellipse'],
      ]);
      expect(result.edges.map((edge) => edge.style?.strokeStyle)).toEqual(['dashed', undefined]);
    });

    it('keeps declared colors and only drops white outlines that would hide the node', () => {
      const result = parseDOT(`digraph {
        subgraph cluster_0 { style=filled; color=lightgrey; node [style=filled, color=white]; a0 -> a1; }
        B [style=filled, color="#1e1e1e", fontcolor=white];
        C [style=filled, fillcolor=yellow, color=yellow];
        D [fillcolor=blue, color="#FFF"];
        E [fillcolor="#ffffff", color=white];
      }`);
      expect(result.nodes.map((node) => node.style)).toEqual([
        undefined,
        undefined,
        { strokeColor: '#1e1e1e' },
        { backgroundColor: 'yellow', strokeColor: 'yellow' },
        { backgroundColor: 'blue', strokeColor: '#FFF' },
        { backgroundColor: '#ffffff' },
      ]);
    });
  });

  describe('node parsing', () => {
    it('should parse rectangle nodes (default shape)', () => {
      const result = parseDOT('digraph { A [shape=box]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('rectangle');
    });

    it('should parse ellipse nodes', () => {
      const result = parseDOT('digraph { Start [shape=ellipse]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('ellipse');
      expect(result.nodes[0].label).toBe('Start');
    });

    it('should parse diamond nodes', () => {
      const result = parseDOT('digraph { Decision [shape=diamond]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('diamond');
    });

    it('should parse cylinder nodes as database', () => {
      const result = parseDOT('digraph { DB [shape=cylinder]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('database');
    });
  });

  describe('direction/layout options', () => {
    it('should parse rankdir LR', () => {
      const result = parseDOT('digraph { rankdir=LR; A -> B; }');
      expect(result.options.direction).toBe('LR');
    });

    it('should default to TB when no rankdir specified', () => {
      const result = parseDOT('digraph { A -> B; }');
      expect(result.options.direction).toBe('TB');
    });

    it('reads root graph [...] attributes and ignores subgraph ones', () => {
      const result = parseDOT(
        'digraph { graph [rankdir=LR]; subgraph s { graph [rankdir=BT]; A } }'
      );
      expect(result.options.direction).toBe('LR');
    });

    it('converts nodesep and ranksep from inches to pixels', () => {
      const result = parseDOT('digraph { nodesep=0.5; graph [ranksep="1.5 equally"]; A -> B; }');
      expect(result.options.nodeSpacing).toBe(36);
      expect(result.options.rankSpacing).toBe(108);
    });

    it('keeps default spacing for missing or invalid nodesep and ranksep', () => {
      const result = parseDOT('digraph { nodesep=wide; ranksep="Infinity"; A -> B; }');
      expect(result.options.nodeSpacing).toBe(50);
      expect(result.options.rankSpacing).toBe(80);
    });
  });

  describe('node styles', () => {
    it('should parse dashed node style', () => {
      const result = parseDOT('digraph { A [style=dashed]; }');
      expect(result.nodes[0].style?.strokeStyle).toBe('dashed');
    });
  });

  describe('error handling', () => {
    it('should throw on invalid DOT syntax', () => {
      expect(() => parseDOT('not valid dot')).toThrow('Invalid DOT syntax');
    });

    it('should handle empty digraph', () => {
      const result = parseDOT('digraph {}');
      expect(result.nodes).toHaveLength(0);
      expect(result.edges).toHaveLength(0);
    });
  });
});
