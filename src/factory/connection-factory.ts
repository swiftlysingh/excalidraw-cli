/**
 * Connection Factory
 *
 * Creates Excalidraw arrow elements for connections between nodes.
 */

import { createBaseElement } from './element-factory.js';
import { calculateBindingPoint } from '../layout/arrow-router.js';
import type {
  ExcalidrawArrow,
  ExcalidrawArrowBinding,
  ExcalidrawBoundElement,
} from '../types/excalidraw.js';
import type { LayoutedEdge, LayoutedNode, EdgeStyle } from '../types/dsl.js';

/**
 * Map DSL edge style to Excalidraw properties
 */
function mapEdgeStyle(style?: EdgeStyle): Partial<ExcalidrawArrow> {
  if (!style) return {};

  const result: Partial<ExcalidrawArrow> = {};
  if (style.strokeColor !== undefined) result.strokeColor = style.strokeColor;
  if (style.strokeWidth !== undefined) result.strokeWidth = style.strokeWidth;
  if (style.strokeStyle !== undefined) result.strokeStyle = style.strokeStyle;
  if (style.roughness !== undefined) result.roughness = style.roughness;
  if (style.startArrowhead !== undefined) result.startArrowhead = style.startArrowhead;
  if (style.endArrowhead !== undefined) result.endArrowhead = style.endArrowhead;
  return result;
}

/**
 * Create an arrow element
 */
export function createArrow(
  edge: LayoutedEdge,
  sourceNode: LayoutedNode,
  targetNode: LayoutedNode,
  boundElements?: ExcalidrawBoundElement[],
  index?: string
): ExcalidrawArrow {
  const styleProps = mapEdgeStyle(edge.style);

  // Use the source point as arrow position
  const x = edge.sourcePoint.x;
  const y = edge.sourcePoint.y;

  // Calculate bounding box for width/height
  let minX = 0,
    maxX = 0,
    minY = 0,
    maxY = 0;
  for (const [px, py] of edge.points) {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }

  const width = maxX - minX;
  const height = maxY - minY;

  // ELK routes edges orthogonally, which Excalidraw draws as elbow arrows.
  // Elbow arrows must be axis-aligned (within Excalidraw's 1px tolerance), so a
  // diagonal route stays a plain arrow. Only the center-to-center fallback, used
  // when ELK returns no route, can be diagonal.
  const elbowed = edge.points.every(
    ([px, py], i) =>
      i === 0 ||
      Math.abs(px - edge.points[i - 1][0]) < 1 ||
      Math.abs(py - edge.points[i - 1][1]) < 1
  );

  return {
    ...createBaseElement('arrow', x, y, width, height, {
      id: edge.id,
      index,
      roundness: null,
      boundElements: boundElements || null,
      ...styleProps,
    }),
    type: 'arrow',
    points: edge.points,
    lastCommittedPoint: null,
    startBinding: calculateBindingPoint(sourceNode, edge.sourcePoint),
    endBinding: calculateBindingPoint(targetNode, edge.targetPoint),
    startArrowhead: styleProps.startArrowhead !== undefined ? styleProps.startArrowhead : null,
    endArrowhead: styleProps.endArrowhead !== undefined ? styleProps.endArrowhead : 'arrow',
    elbowed,
    ...(elbowed && { fixedSegments: null, startIsSpecial: null, endIsSpecial: null }),
  } as ExcalidrawArrow;
}

/**
 * Create arrow with explicit bindings
 */
export function createArrowWithBindings(
  id: string,
  x: number,
  y: number,
  points: Array<[number, number]>,
  startBinding: ExcalidrawArrowBinding | null,
  endBinding: ExcalidrawArrowBinding | null,
  boundElements?: ExcalidrawBoundElement[],
  style?: EdgeStyle
): ExcalidrawArrow {
  const styleProps = mapEdgeStyle(style);

  // Calculate bounding box
  let minX = 0,
    maxX = 0,
    minY = 0,
    maxY = 0;
  for (const [px, py] of points) {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }

  return {
    ...createBaseElement('arrow', x, y, maxX - minX, maxY - minY, {
      id,
      roundness: { type: 2 },
      boundElements: boundElements || null,
      ...styleProps,
    }),
    type: 'arrow',
    points,
    lastCommittedPoint: null,
    startBinding,
    endBinding,
    startArrowhead: styleProps.startArrowhead !== undefined ? styleProps.startArrowhead : null,
    endArrowhead: styleProps.endArrowhead !== undefined ? styleProps.endArrowhead : 'arrow',
    elbowed: false,
  } as ExcalidrawArrow;
}
