/**
 * DOT/Graphviz Parser
 *
 * Parses DOT language syntax and converts to FlowchartGraph.
 * Uses ts-graphviz library for parsing.
 *
 * Supported DOT features:
 *   - digraph and graph declarations
 *   - Node declarations with labels and shapes
 *   - Edges: A -> B (directed), A -- B (undirected), and {A B} node groups
 *   - Edge labels: [label="text"]
 *   - Node shapes: [shape=diamond|ellipse|box|cylinder]
 *   - Graph attributes: rankdir=TB|BT|LR|RL, nodesep, ranksep (bare or in graph [...])
 *   - Dashed edges: [style=dashed]
 *   - Subgraphs (flattened to regular nodes)
 *   - Color attributes (fillcolor, color)
 *   - Scoped node/edge defaults and label line-break/backslash escapes
 */

import {
  parse,
  type AttributeASTNode,
  type CommentASTNode,
  type GraphASTNode,
  type LiteralASTNode,
  type SubgraphASTNode,
} from 'ts-graphviz/ast';
import { nanoid } from 'nanoid';
import type {
  FlowchartGraph,
  GraphNode,
  GraphEdge,
  LayoutOptions,
  NodeType,
  FlowDirection,
  NodeStyle,
  EdgeStyle,
} from '../types/dsl.js';
import { DEFAULT_LAYOUT_OPTIONS } from '../types/dsl.js';

type DotAttributes = Map<string, LiteralASTNode>;
// Like Graphviz, a subgraph stores only its own defaults and reads through to
// its parent's current ones. Subgraph names are scoped to their parent.
type DotScope = {
  node: DotAttributes;
  edge: DotAttributes;
  parent?: DotScope;
  subgraphs: Map<string, DotScope>;
};

function inheritedDefaults(scope: DotScope | undefined, kind: 'node' | 'edge'): DotAttributes {
  return scope ? new Map([...inheritedDefaults(scope.parent, kind), ...scope[kind]]) : new Map();
}

function applyAttributes(
  attributes: DotAttributes,
  statements: readonly (AttributeASTNode | CommentASTNode)[]
): void {
  for (const statement of statements) {
    if (statement.type !== 'Attribute') continue;
    attributes.set(statement.key.value, statement.value);
  }
}

function getAttribute(attributes: DotAttributes, key: string, nodeId?: string): string | undefined {
  const literal = attributes.get(key);
  if (!literal) return undefined;
  if (literal.quoted === 'html') return `<${literal.value}>`;
  if (key !== 'label') return literal.value;
  // Decode once, after defaults are assigned, so escaped backslashes stay literal.
  // \n, \l, and \r end a line, so a final one adds no empty line.
  return literal.value.replace(
    /\\([nlr\\N])/g,
    (match, escape: string, offset: number, value: string) => {
      if (escape === 'N') return nodeId ?? match;
      if (escape === '\\') return '\\';
      return offset + match.length === value.length ? '' : '\n';
    }
  );
}

/**
 * Map DOT shape names to our NodeType
 */
function mapDotShape(dotShape: string | undefined): NodeType {
  if (!dotShape) return 'rectangle';

  const shape = dotShape.toLowerCase();

  switch (shape) {
    case 'ellipse':
    case 'oval':
    case 'circle':
      return 'ellipse';
    case 'diamond':
      return 'diamond';
    case 'cylinder':
    case 'record':
    case 'mrecord':
      return 'database';
    case 'box':
    case 'rect':
    case 'rectangle':
    case 'square':
    default:
      return 'rectangle';
  }
}

/**
 * Map DOT rankdir to our FlowDirection
 */
function mapRankDir(rankdir: string | undefined): FlowDirection | undefined {
  if (!rankdir) return undefined;

  const dir = rankdir.toUpperCase();
  if (dir === 'TB' || dir === 'BT' || dir === 'LR' || dir === 'RL') {
    return dir as FlowDirection;
  }
  return undefined;
}

/**
 * Check if a DOT style attribute contains a specific style value.
 * DOT style attributes can be comma-separated (e.g., "filled,dashed").
 * This function splits by comma and checks for exact matches to avoid
 * false positives like "dashedline" matching "dashed".
 */
function hasStyleValue(styleAttr: string, value: string): boolean {
  const styles = styleAttr.split(',').map((s) => s.trim().toLowerCase());
  return styles.includes(value.toLowerCase());
}

/**
 * Extract node style from DOT attributes
 */
function extractNodeStyle(attributes: DotAttributes): NodeStyle | undefined {
  const style: NodeStyle = {};
  let hasStyle = false;

  const fillcolor = getAttribute(attributes, 'fillcolor');
  if (fillcolor) {
    style.backgroundColor = fillcolor;
    hasStyle = true;
  }

  // Flattening drops cluster backgrounds, so a white outline with no fill
  // (the classic Graphviz cluster example) would leave the node invisible.
  const color = getAttribute(attributes, 'color');
  const white = /^(white|#fff|#ffffff)$/i;
  if (color && !(white.test(color) && (!fillcolor || white.test(fillcolor)))) {
    style.strokeColor = color;
    hasStyle = true;
  }

  const styleAttr = getAttribute(attributes, 'style');
  if (styleAttr) {
    if (hasStyleValue(styleAttr, 'dashed')) {
      style.strokeStyle = 'dashed';
      hasStyle = true;
    } else if (hasStyleValue(styleAttr, 'dotted')) {
      style.strokeStyle = 'dotted';
      hasStyle = true;
    }
  }

  return hasStyle ? style : undefined;
}

/**
 * Extract edge style from DOT attributes
 */
function extractEdgeStyle(attributes: DotAttributes): EdgeStyle | undefined {
  const style: EdgeStyle = {};
  let hasStyle = false;

  const color = getAttribute(attributes, 'color');
  if (color) {
    style.strokeColor = color;
    hasStyle = true;
  }

  const styleAttr = getAttribute(attributes, 'style');
  if (styleAttr) {
    if (hasStyleValue(styleAttr, 'dashed')) {
      style.strokeStyle = 'dashed';
      hasStyle = true;
    } else if (hasStyleValue(styleAttr, 'dotted')) {
      style.strokeStyle = 'dotted';
      hasStyle = true;
    }
  }

  return hasStyle ? style : undefined;
}

/**
 * Parse DOT string into a FlowchartGraph
 */
export function parseDOT(input: string): FlowchartGraph {
  let rootGraph: GraphASTNode;

  try {
    const graph = parse(input).children.find((statement) => statement.type === 'Graph');
    if (!graph) throw new Error('Expected a graph');
    rootGraph = graph;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid DOT syntax: ${message}`, { cause: error });
  }

  const nodes = new Map<string, { id: string; attributes: DotAttributes }>();
  const edges: GraphEdge[] = [];
  const graphAttributes: DotAttributes = new Map();

  function getNode(id: string, scope: DotScope) {
    let node = nodes.get(id);
    if (!node) {
      // Defaults apply at first creation, including nodes first seen in an edge.
      node = { id: nanoid(10), attributes: inheritedDefaults(scope, 'node') };
      nodes.set(id, node);
    }
    return node;
  }

  // The model returned by fromDot discards default statement order.
  function visit(graph: GraphASTNode | SubgraphASTNode, scope: DotScope): void {
    for (const statement of graph.children) {
      switch (statement.type) {
        case 'Attribute':
          if (graph === rootGraph) applyAttributes(graphAttributes, [statement]);
          break;
        case 'AttributeList':
          if (statement.kind === 'Node') applyAttributes(scope.node, statement.children);
          else if (statement.kind === 'Edge') applyAttributes(scope.edge, statement.children);
          else if (graph === rootGraph) applyAttributes(graphAttributes, statement.children);
          break;
        case 'Node':
          applyAttributes(getNode(statement.id.value, scope).attributes, statement.children);
          break;
        case 'Edge': {
          const targets = statement.targets.map((target) => {
            const refs = target.type === 'NodeRefGroup' ? target.children : [target];
            return [...new Set(refs.map((ref) => getNode(ref.id.value, scope)))];
          });
          const attributes = inheritedDefaults(scope, 'edge');
          applyAttributes(attributes, statement.children);
          const style = extractEdgeStyle(attributes);
          for (let i = 0; i < targets.length - 1; i++) {
            for (const source of targets[i]) {
              for (const target of targets[i + 1]) {
                edges.push({
                  id: nanoid(10),
                  source: source.id,
                  target: target.id,
                  label: getAttribute(attributes, 'label'),
                  style: rootGraph.directed ? style : { ...style, endArrowhead: null },
                });
              }
            }
          }
          break;
        }
        case 'Subgraph': {
          const name = statement.id?.value;
          let child = name === undefined ? undefined : scope.subgraphs.get(name);
          if (!child) {
            child = { node: new Map(), edge: new Map(), parent: scope, subgraphs: new Map() };
            if (name !== undefined) scope.subgraphs.set(name, child);
          }
          visit(statement, child);
          break;
        }
      }
    }
  }

  visit(rootGraph, { node: new Map(), edge: new Map(), subgraphs: new Map() });
  const options: LayoutOptions = { ...DEFAULT_LAYOUT_OPTIONS };
  const direction = mapRankDir(getAttribute(graphAttributes, 'rankdir'));
  if (direction) options.direction = direction;
  // DOT spacing is in inches; layout spacing is in pixels at 72 dpi.
  const nodeSpacing = parseFloat(getAttribute(graphAttributes, 'nodesep') ?? '') * 72;
  if (Number.isFinite(nodeSpacing) && nodeSpacing > 0) {
    options.nodeSpacing = Math.round(nodeSpacing);
  }
  const rankSpacing = parseFloat(getAttribute(graphAttributes, 'ranksep') ?? '') * 72;
  if (Number.isFinite(rankSpacing) && rankSpacing > 0) {
    options.rankSpacing = Math.round(rankSpacing);
  }

  return {
    nodes: Array.from(
      nodes,
      ([nodeId, { id, attributes }]): GraphNode => ({
        id,
        type: mapDotShape(getAttribute(attributes, 'shape')),
        label: getAttribute(attributes, 'label', nodeId) ?? nodeId,
        style: extractNodeStyle(attributes),
      })
    ),
    edges,
    options,
  };
}
