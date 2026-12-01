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
      [String.raw`a\\b`, 'a\\b'],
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
    it('should parse nodes from a simple digraph', () => {
      const result = parseDOT('digraph { A; B; C; }');
      expect(result.nodes).toHaveLength(3);
      expect(result.nodes.map((n) => n.label).sort()).toEqual(['A', 'B', 'C']);
    });

    it('should parse rectangle nodes (default shape)', () => {
      const result = parseDOT('digraph { A [shape=box]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('rectangle');
    });

    it('should parse rectangle nodes with rect shape', () => {
      const result = parseDOT('digraph { A [shape=rect]; }');
      expect(result.nodes[0].type).toBe('rectangle');
    });

    it('should parse ellipse nodes', () => {
      const result = parseDOT('digraph { Start [shape=ellipse]; }');
      expect(result.nodes).toHaveLength(1);
      expect(result.nodes[0].type).toBe('ellipse');
      expect(result.nodes[0].label).toBe('Start');
    });

    it('should parse oval nodes as ellipse', () => {
      const result = parseDOT('digraph { End [shape=oval]; }');
      expect(result.nodes[0].type).toBe('ellipse');
    });

    it('should parse circle nodes as ellipse', () => {
      // Note: 'node' (case-insensitive) is a DOT keyword for setting default node attributes
      const result = parseDOT('digraph { MyNode [shape=circle]; }');
      expect(result.nodes[0].type).toBe('ellipse');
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

    it('should parse record nodes as database', () => {
      const result = parseDOT('digraph { Storage [shape=record]; }');
      expect(result.nodes[0].type).toBe('database');
    });

    it('should use label attribute when provided', () => {
      const result = parseDOT('digraph { A [label="Process Step"]; }');
      expect(result.nodes[0].label).toBe('Process Step');
    });

    it('should use node ID as label when no label attribute', () => {
      const result = parseDOT('digraph { ProcessStep; }');
      expect(result.nodes[0].label).toBe('ProcessStep');
    });

    it('should handle quoted node IDs', () => {
      const result = parseDOT('digraph { "Node With Spaces"; }');
      expect(result.nodes[0].label).toBe('Node With Spaces');
    });
  });

  describe('edge parsing', () => {
    it('should parse simple directed edges', () => {
      const result = parseDOT('digraph { A -> B; }');
      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);

      const sourceNode = result.nodes.find((n) => n.label === 'A');
      const targetNode = result.nodes.find((n) => n.label === 'B');
      expect(result.edges[0].source).toBe(sourceNode?.id);
      expect(result.edges[0].target).toBe(targetNode?.id);
    });

    it('should parse edge chains', () => {
      const result = parseDOT('digraph { A -> B -> C; }');
      expect(result.nodes).toHaveLength(3);
      expect(result.edges).toHaveLength(2);
    });

    it('should parse multiple edges', () => {
      const result = parseDOT('digraph { A -> B; B -> C; C -> A; }');
      expect(result.edges).toHaveLength(3);
    });

    it('should parse labeled edges', () => {
      const result = parseDOT('digraph { A -> B [label="yes"]; }');
      expect(result.edges[0].label).toBe('yes');
    });

    it('should parse dashed edges', () => {
      const result = parseDOT('digraph { A -> B [style=dashed]; }');
      expect(result.edges[0].style?.strokeStyle).toBe('dashed');
    });

    it('should parse dotted edges', () => {
      const result = parseDOT('digraph { A -> B [style=dotted]; }');
      expect(result.edges[0].style?.strokeStyle).toBe('dotted');
    });

    it('should parse edge color', () => {
      const result = parseDOT('digraph { A -> B [color=red]; }');
      expect(result.edges[0].style?.strokeColor).toBe('red');
    });

    it('should parse undirected graph edges', () => {
      const result = parseDOT('graph { A -- B; }');
      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);
      expect(result.edges[0].style).toEqual({ endArrowhead: null });
    });
  });

  describe('direction/layout options', () => {
    it('should parse rankdir TB', () => {
      const result = parseDOT('digraph { rankdir=TB; A -> B; }');
      expect(result.options.direction).toBe('TB');
    });

    it('should parse rankdir LR', () => {
      const result = parseDOT('digraph { rankdir=LR; A -> B; }');
      expect(result.options.direction).toBe('LR');
    });

    it('should parse rankdir BT', () => {
      const result = parseDOT('digraph { rankdir=BT; A -> B; }');
      expect(result.options.direction).toBe('BT');
    });

    it('should parse rankdir RL', () => {
      const result = parseDOT('digraph { rankdir=RL; A -> B; }');
      expect(result.options.direction).toBe('RL');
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
    it('should parse fillcolor attribute', () => {
      const result = parseDOT('digraph { A [fillcolor=lightblue]; }');
      expect(result.nodes[0].style?.backgroundColor).toBe('lightblue');
    });

    it('should parse color attribute as stroke color', () => {
      const result = parseDOT('digraph { A [color=red]; }');
      expect(result.nodes[0].style?.strokeColor).toBe('red');
    });

    it('should parse dashed node style', () => {
      const result = parseDOT('digraph { A [style=dashed]; }');
      expect(result.nodes[0].style?.strokeStyle).toBe('dashed');
    });
  });

  describe('subgraph handling', () => {
    it('should flatten subgraph nodes to main graph', () => {
      const result = parseDOT(`
        digraph {
          subgraph cluster_0 {
            A; B;
          }
          C;
        }
      `);
      expect(result.nodes).toHaveLength(3);
      expect(result.nodes.map((n) => n.label).sort()).toEqual(['A', 'B', 'C']);
    });

    it('should preserve edges within subgraphs', () => {
      const result = parseDOT(`
        digraph {
          subgraph cluster_0 {
            A -> B;
          }
          B -> C;
        }
      `);
      expect(result.edges).toHaveLength(2);
    });

    it('should handle nested subgraphs', () => {
      const result = parseDOT(`
        digraph {
          subgraph cluster_outer {
            subgraph cluster_inner {
              A;
            }
            B;
          }
          C;
        }
      `);
      expect(result.nodes).toHaveLength(3);
    });
  });

  describe('complex flowcharts', () => {
    it('should parse a decision tree flowchart', () => {
      const dot = `
        digraph {
          rankdir=TB;
          
          Start [shape=ellipse];
          Process [shape=box];
          Decision [shape=diamond];
          End [shape=ellipse];
          
          Start -> Process;
          Process -> Decision;
          Decision -> End [label="yes"];
          Decision -> Process [label="no"];
        }
      `;
      const result = parseDOT(dot);

      expect(result.nodes).toHaveLength(4);
      expect(result.edges).toHaveLength(4);

      const startNode = result.nodes.find((n) => n.label === 'Start');
      const decisionNode = result.nodes.find((n) => n.label === 'Decision');
      expect(startNode?.type).toBe('ellipse');
      expect(decisionNode?.type).toBe('diamond');

      const yesEdge = result.edges.find((e) => e.label === 'yes');
      const noEdge = result.edges.find((e) => e.label === 'no');
      expect(yesEdge).toBeDefined();
      expect(noEdge).toBeDefined();
    });

    it('should parse a login flow from the issue example', () => {
      const dot = `
        digraph {
          Start -> Process -> Decision;
          Decision -> End [label="yes"];
          Decision -> Process [label="no"];
          
          Start [shape=ellipse];
          Decision [shape=diamond];
          End [shape=ellipse];
        }
      `;
      const result = parseDOT(dot);

      expect(result.nodes.length).toBeGreaterThanOrEqual(4);
      expect(result.edges.length).toBeGreaterThanOrEqual(4);
    });

    it('should deduplicate nodes referenced multiple times', () => {
      const result = parseDOT('digraph { A -> B; B -> C; A -> C; }');
      expect(result.nodes).toHaveLength(3);
    });
  });

  describe('error handling', () => {
    it('should throw on invalid DOT syntax', () => {
      expect(() => parseDOT('not valid dot')).toThrow('Invalid DOT syntax');
    });

    it('should throw on unclosed braces', () => {
      expect(() => parseDOT('digraph { A -> B')).toThrow();
    });

    it('should handle empty digraph', () => {
      const result = parseDOT('digraph {}');
      expect(result.nodes).toHaveLength(0);
      expect(result.edges).toHaveLength(0);
    });

    it('should handle digraph with only whitespace', () => {
      const result = parseDOT('digraph {   }');
      expect(result.nodes).toHaveLength(0);
    });
  });

  describe('named graphs', () => {
    it('should parse named digraph', () => {
      const result = parseDOT('digraph MyGraph { A -> B; }');
      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);
    });

    it('should parse strict digraph', () => {
      const result = parseDOT('strict digraph { A -> B; A -> B; }');
      expect(result.nodes).toHaveLength(2);
      // In strict mode, duplicate edges should be merged by ts-graphviz
      // The edge count depends on how ts-graphviz handles strict mode
      expect(result.edges.length).toBeGreaterThanOrEqual(1);
    });
  });
});
