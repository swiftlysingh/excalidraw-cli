/**
 * Excalidraw Generator
 *
 * Assembles a complete Excalidraw file from a layouted graph.
 */

import { nanoid } from 'nanoid';
import { createIndexAllocator } from '../factory/element-factory.js';
import {
  createNode,
  createArrow,
  createNodeLabel,
  createEdgeLabel,
  createImageElement,
  createPositionedImageElement,
  createFileData,
  generateFileId,
  getImageDimensions,
} from '../factory/index.js';
import type {
  ExcalidrawFile,
  ExcalidrawElement,
  ExcalidrawBoundElement,
  ExcalidrawFileData,
} from '../types/excalidraw.js';
import { DEFAULT_APP_STATE } from '../types/excalidraw.js';
import type {
  LayoutedGraph,
  LayoutedNode,
  LayoutedImage,
  ScatterConfig,
} from '../types/dsl.js';
import { getAnchorOffset } from '../layout/elk-layout.js';

const SOURCE_URL = 'https://github.com/swiftlysingh/excalidraw-cli';

/**
 * Generate scattered images across the canvas
 */
function generateScatteredImages(
  scatter: ScatterConfig[],
  canvasWidth: number,
  canvasHeight: number,
  elements: ExcalidrawElement[],
  files: Record<string, ExcalidrawFileData>,
  nextIndex: () => string,
  libraryPath?: string
): void {
  for (const config of scatter) {
    const width = config.width || 30;
    const height = config.height || 30;

    // Generate random positions avoiding the center area
    for (let i = 0; i < config.count; i++) {
      const x = Math.random() * (canvasWidth - width);
      const y = Math.random() * (canvasHeight - height);

      const fileId = generateFileId();
      const imageId = nanoid(10);

      // Create file data
      const fileData = createFileData(config.src, fileId, libraryPath);
      if (fileData) {
        files[fileId] = fileData;

        // Create image element
        const imageElement = createPositionedImageElement(
          { id: imageId, src: config.src, x, y, width, height },
          fileId,
          nextIndex()
        );
        elements.push(imageElement);
      }
    }
  }
}

/**
 * Generate an Excalidraw file from a layouted graph
 */
export function generateExcalidraw(graph: LayoutedGraph): ExcalidrawFile {
  const nextIndex = createIndexAllocator();

  const elements: ExcalidrawElement[] = [];
  const files: Record<string, ExcalidrawFileData> = {};

  // Generate scattered images (from @scatter directives)
  if (graph.scatter && graph.scatter.length > 0) {
    generateScatteredImages(
      graph.scatter,
      graph.width,
      graph.height,
      elements,
      files,
      nextIndex,
      graph.library
    );
  }

  // Build a map of node IDs to nodes for quick lookup
  const nodeMap = new Map<string, LayoutedNode>();
  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
  }

  const usedIds = new Set([
    ...elements.map((element) => element.id),
    ...nodeMap.keys(),
    ...graph.edges.map((edge) => edge.id),
    ...(graph.images ?? []).map((image) => image.id),
  ]);
  function nextLabelId(containerId: string): string {
    let id = `text-${containerId}`;
    while (usedIds.has(id)) id = `text-${id}`;
    usedIds.add(id);
    return id;
  }

  // Calculate bound elements for each node (shapes and images are both bindable)
  const nodeBoundElements = new Map<string, ExcalidrawBoundElement[]>();
  // Image nodes whose file could not be loaded emit no element to bind to.
  const missingImageNodes = new Set<string>();

  for (const edge of graph.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);

    if (sourceNode) {
      if (!nodeBoundElements.has(edge.source)) {
        nodeBoundElements.set(edge.source, []);
      }
      nodeBoundElements.get(edge.source)!.push({ id: edge.id, type: 'arrow' });
    }

    if (targetNode) {
      if (!nodeBoundElements.has(edge.target)) {
        nodeBoundElements.set(edge.target, []);
      }
      nodeBoundElements.get(edge.target)!.push({ id: edge.id, type: 'arrow' });
    }
  }

  // Create elements for nodes
  for (const node of graph.nodes) {
    if (node.type === 'image' && node.image) {
      // Create image element
      const fileId = generateFileId();
      const fileData = createFileData(node.image.src, fileId, graph.library);
      if (fileData) {
        files[fileId] = fileData;
        const imageElement = createImageElement(
          node,
          fileId,
          nextIndex(),
          nodeBoundElements.get(node.id)
        );
        elements.push(imageElement);
      } else {
        missingImageNodes.add(node.id);
      }
    } else {
      const shapeIndex = nextIndex();
      const textElement = createNodeLabel(node, { id: nextLabelId(node.id), index: nextIndex() });
      const boundElements: ExcalidrawBoundElement[] = [
        ...(nodeBoundElements.get(node.id) ?? []),
        { id: textElement.id, type: 'text' },
      ];
      elements.push(createNode(node, boundElements, shapeIndex), textElement);

      // Create decoration images for this node
      if (node.decorations) {
        for (const decoration of node.decorations) {
          const dims = getImageDimensions(decoration.src, decoration.width, decoration.height);
          const offset = getAnchorOffset(
            decoration.anchor,
            node.width,
            node.height,
            dims.width,
            dims.height
          );

          const fileId = generateFileId();
          const fileData = createFileData(decoration.src, fileId, graph.library);
          if (fileData) {
            files[fileId] = fileData;

            const decorationImage: LayoutedImage = {
              id: nanoid(10),
              src: decoration.src,
              x: node.x + offset.x,
              y: node.y + offset.y,
              width: dims.width,
              height: dims.height,
            };
            const imageElement = createPositionedImageElement(decorationImage, fileId, nextIndex());
            elements.push(imageElement);
          }
        }
      }
    }
  }

  // Create arrow elements for edges
  for (const edge of graph.edges) {
    const sourceNode = nodeMap.get(edge.source);
    const targetNode = nodeMap.get(edge.target);

    if (!sourceNode || !targetNode) {
      console.warn(`Skipping edge ${edge.id}: missing source or target node`);
      continue;
    }

    // Create arrow with bound text if it has a label
    const labelId = edge.label ? nextLabelId(edge.id) : undefined;
    const boundElements = labelId ? [{ id: labelId, type: 'text' as const }] : undefined;
    const arrowElement = createArrow(edge, sourceNode, targetNode, boundElements, nextIndex());
    if (missingImageNodes.has(edge.source)) arrowElement.startBinding = null;
    if (missingImageNodes.has(edge.target)) arrowElement.endBinding = null;
    elements.push(arrowElement);

    // Create text label for the edge if it has one
    if (edge.label) {
      const textElement = createEdgeLabel(
        edge.label,
        edge.points,
        edge.sourcePoint.x,
        edge.sourcePoint.y,
        edge.id,
        { id: labelId, index: nextIndex() }
      );
      elements.push(textElement);
    }
  }

  // Create positioned images (from @image directives)
  if (graph.images) {
    for (const image of graph.images) {
      const fileId = generateFileId();
      const fileData = createFileData(image.src, fileId, graph.library);
      if (fileData) {
        files[fileId] = fileData;
        const imageElement = createPositionedImageElement(image, fileId, nextIndex());
        elements.push(imageElement);
      }
    }
  }

  return {
    type: 'excalidraw',
    version: 2,
    source: SOURCE_URL,
    elements,
    appState: { ...DEFAULT_APP_STATE },
    files,
  };
}

/**
 * Serialize an Excalidraw file to JSON string
 */
export function serializeExcalidraw(file: ExcalidrawFile, pretty = true): string {
  return JSON.stringify(file, null, pretty ? 2 : undefined);
}

// Re-export
export { DEFAULT_APP_STATE } from '../types/excalidraw.js';
