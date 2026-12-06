import { describe, it, expect } from 'vitest';
import { parseJSON } from '../../../src/parser/json-parser.js';
import { NODE_TYPES } from '../../../src/types/dsl.js';

describe('JSON parser', () => {
  it.each(NODE_TYPES)('keeps the %s node type', (type) => {
    const graph = parseJSON({ nodes: [{ id: 'a', label: 'A', type }], edges: [] });
    expect(graph.nodes[0].type).toBe(type);
  });

  it('falls back to rectangle for an unknown node type', () => {
    const graph = parseJSON({
      nodes: [{ id: 'a', label: 'A', type: 'hexagon' as never }],
      edges: [],
    });
    expect(graph.nodes[0].type).toBe('rectangle');
  });
});
