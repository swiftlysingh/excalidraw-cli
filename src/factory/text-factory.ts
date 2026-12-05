/**
 * Text Factory
 *
 * Creates Excalidraw text elements for labels.
 */

import { createBaseElement } from './element-factory.js';
import { measureTextWidth } from './font-metrics.js';
import { pathFractionAt } from '../layout/arrow-router.js';
import type {
  ExcalidrawText,
  ExcalidrawTextAlign,
  ExcalidrawVerticalAlign,
} from '../types/excalidraw.js';
import type { LayoutedNode } from '../types/dsl.js';

/**
 * Default font settings
 */
const DEFAULT_FONT_SIZE = 20;
const DEFAULT_FONT_FAMILY = 5; // Excalifont
const DEFAULT_LINE_HEIGHT = 1.25;

/**
 * Calculate text dimensions
 */
export function calculateTextDimensions(
  text: string,
  fontSize = DEFAULT_FONT_SIZE,
  fontFamily = DEFAULT_FONT_FAMILY
): { width: number; height: number } {
  // Measure what Excalidraw renders: it normalizes line endings and expands tabs.
  const normalized = text.replace(/\r?\n|\r/g, '\n').replace(/\t/g, '        ');
  const lines = normalized.split('\n');
  const lineCount = lines.length;
  const maxLineLength = Math.max(...lines.map((l) => l.length));
  const lineHeight = fontSize * DEFAULT_LINE_HEIGHT;

  return {
    // Fall back to an average character width if the bundled font is missing.
    width: measureTextWidth(normalized, fontSize, fontFamily) ?? maxLineLength * fontSize * 0.6,
    height: lineCount * lineHeight,
  };
}

interface TextOptions {
  id?: string;
  index?: string;
  fontSize?: number;
  fontFamily?: number;
  textAlign?: ExcalidrawTextAlign;
  verticalAlign?: ExcalidrawVerticalAlign;
  strokeColor?: string;
}

/**
 * Create a standalone text element
 */
export function createText(
  text: string,
  x: number,
  y: number,
  options?: TextOptions
): ExcalidrawText {
  const fontSize = options?.fontSize ?? DEFAULT_FONT_SIZE;
  const fontFamily = options?.fontFamily ?? DEFAULT_FONT_FAMILY;
  const dims = calculateTextDimensions(text, fontSize, fontFamily);

  return {
    ...createBaseElement('text', x, y, dims.width, dims.height, {
      id: options?.id,
      index: options?.index,
      roundness: null,
      strokeColor: options?.strokeColor,
    }),
    type: 'text',
    text,
    fontSize,
    fontFamily,
    textAlign: options?.textAlign ?? 'center',
    verticalAlign: options?.verticalAlign ?? 'middle',
    containerId: null,
    originalText: text,
    autoResize: true,
    lineHeight: DEFAULT_LINE_HEIGHT,
  } as ExcalidrawText;
}

/**
 * Create a text element bound to a container (shape or arrow)
 */
export function createBoundText(
  text: string,
  containerId: string,
  centerX: number,
  centerY: number,
  options?: TextOptions
): ExcalidrawText {
  const element = createText(text, centerX, centerY, options);
  element.x -= element.width / 2;
  element.y -= element.height / 2;
  element.containerId = containerId;
  return element;
}

/**
 * Create a text label for a node (centered inside the shape)
 */
export function createNodeLabel(
  node: LayoutedNode,
  options?: Pick<TextOptions, 'fontSize' | 'index' | 'id'>
): ExcalidrawText {
  return createBoundText(node.label, node.id, node.x + node.width / 2, node.y + node.height / 2, {
    id: options?.id ?? `text-${node.id}`,
    index: options?.index,
    fontSize: options?.fontSize ?? node.style?.fontSize,
    fontFamily: node.style?.fontFamily,
  });
}

/**
 * Create a text label for an edge, at `center` when layout reserved a spot
 * for it, otherwise at the arrow's midpoint
 */
export function createEdgeLabel(
  label: string,
  points: Array<[number, number]>,
  startX: number,
  startY: number,
  arrowId: string,
  options?: Pick<TextOptions, 'fontSize' | 'id' | 'index'> & {
    center?: { x: number; y: number };
  }
): ExcalidrawText {
  if (options?.center) {
    const { center, ...textOptions } = options;
    const element = createBoundText(label, arrowId, center.x, center.y, textOptions);
    // Without labelPosition Excalidraw re-centers the label on the arrow's
    // middle point or segment on first edit, away from the reserved space.
    element.labelPosition =
      pathFractionAt(points, { x: center.x - startX, y: center.y - startY }) ?? null;
    return element;
  }

  // Find midpoint of the arrow path
  let midX: number;
  let midY: number;

  if (points.length === 2) {
    // Simple two-point arrow
    midX = startX + (points[0][0] + points[1][0]) / 2;
    midY = startY + (points[0][1] + points[1][1]) / 2;
  } else if (points.length > 2) {
    // Multi-point arrow - use middle point or interpolate
    const midIndex = Math.floor(points.length / 2);
    midX = startX + points[midIndex][0];
    midY = startY + points[midIndex][1];
  } else {
    midX = startX;
    midY = startY;
  }

  return createBoundText(label, arrowId, midX, midY, options);
}
