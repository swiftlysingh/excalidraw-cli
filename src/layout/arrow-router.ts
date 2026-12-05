/**
 * Arrow Router
 *
 * Calculates binding points for arrows connecting to shapes.
 */

import type { LayoutedNode } from '../types/dsl.js';
import type { ExcalidrawArrowBinding } from '../types/excalidraw.js';

/**
 * Calculate the binding point for an arrow endpoint on a node.
 * Returns normalized coordinates [0-1] relative to the node.
 */
export function calculateBindingPoint(
  node: LayoutedNode,
  arrowPoint: { x: number; y: number }
): ExcalidrawArrowBinding {
  // Calculate relative position
  const relX = (arrowPoint.x - node.x) / node.width;
  const relY = (arrowPoint.y - node.y) / node.height;

  // Clamp to valid range [0, 1]
  const fixedX = Math.max(0, Math.min(1, relX));
  const fixedY = Math.max(0, Math.min(1, relY));

  return {
    elementId: node.id,
    mode: 'orbit',
    fixedPoint: [fixedX, fixedY],
  };
}

/**
 * Arc-length fraction (0-1) of the polyline point closest to `target`, which
 * is how Excalidraw stores an arrow label's `labelPosition`. Exact on straight
 * segments; rounded arrows measure along their curve, so it is close there.
 */
export function pathFractionAt(
  points: Array<[number, number]>,
  target: { x: number; y: number }
): number | undefined {
  let total = 0;
  let closest = { distance: Infinity, length: 0 };
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const dx = points[i][0] - ax;
    const dy = points[i][1] - ay;
    const length = Math.hypot(dx, dy);
    const t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((target.x - ax) * dx + (target.y - ay) * dy) / length ** 2));
    const distance = Math.hypot(ax + t * dx - target.x, ay + t * dy - target.y);
    if (distance < closest.distance) closest = { distance, length: total + t * length };
    total += length;
  }
  return total > 0 ? closest.length / total : undefined;
}

/**
 * Find the best connection point on a node's edge for an arrow
 * coming from a given direction.
 */
export function findEdgeConnectionPoint(
  node: LayoutedNode,
  fromPoint: { x: number; y: number }
): { x: number; y: number; binding: ExcalidrawArrowBinding } {
  const centerX = node.x + node.width / 2;
  const centerY = node.y + node.height / 2;

  // Calculate angle from center to fromPoint
  const dx = fromPoint.x - centerX;
  const dy = fromPoint.y - centerY;
  const angle = Math.atan2(dy, dx);

  // Determine which edge to connect to based on angle
  // Top: -3π/4 to -π/4
  // Right: -π/4 to π/4
  // Bottom: π/4 to 3π/4
  // Left: 3π/4 to -3π/4 (wrapping)

  let x: number;
  let y: number;
  let relX: number;
  let relY: number;

  if (angle >= -Math.PI / 4 && angle < Math.PI / 4) {
    // Connect to right edge
    x = node.x + node.width;
    y = centerY;
    relX = 1;
    relY = 0.5;
  } else if (angle >= Math.PI / 4 && angle < (3 * Math.PI) / 4) {
    // Connect to bottom edge
    x = centerX;
    y = node.y + node.height;
    relX = 0.5;
    relY = 1;
  } else if (angle >= (-3 * Math.PI) / 4 && angle < -Math.PI / 4) {
    // Connect to top edge
    x = centerX;
    y = node.y;
    relX = 0.5;
    relY = 0;
  } else {
    // Connect to left edge
    x = node.x;
    y = centerY;
    relX = 0;
    relY = 0.5;
  }

  return {
    x,
    y,
    binding: {
      elementId: node.id,
      mode: 'orbit',
      fixedPoint: [relX, relY],
    },
  };
}

/**
 * Calculate arrow binding for a source node (where arrow starts)
 */
export function calculateStartBinding(
  sourceNode: LayoutedNode,
  targetNode: LayoutedNode
): { point: { x: number; y: number }; binding: ExcalidrawArrowBinding } {
  const targetCenter = {
    x: targetNode.x + targetNode.width / 2,
    y: targetNode.y + targetNode.height / 2,
  };

  const result = findEdgeConnectionPoint(sourceNode, targetCenter);
  return { point: { x: result.x, y: result.y }, binding: result.binding };
}

/**
 * Calculate arrow binding for a target node (where arrow ends)
 */
export function calculateEndBinding(
  sourceNode: LayoutedNode,
  targetNode: LayoutedNode
): { point: { x: number; y: number }; binding: ExcalidrawArrowBinding } {
  const sourceCenter = {
    x: sourceNode.x + sourceNode.width / 2,
    y: sourceNode.y + sourceNode.height / 2,
  };

  const result = findEdgeConnectionPoint(targetNode, sourceCenter);
  return { point: { x: result.x, y: result.y }, binding: result.binding };
}
