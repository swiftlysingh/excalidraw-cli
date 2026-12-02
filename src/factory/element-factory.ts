/**
 * Base Element Factory
 *
 * Creates base Excalidraw element properties shared by all elements.
 */

import { nanoid } from 'nanoid';
import type { ExcalidrawElementBase } from '../types/excalidraw.js';
import { DEFAULT_ELEMENT_STYLE } from '../types/excalidraw.js';

const INDEX_DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const INDEX_BASE = BigInt(INDEX_DIGITS.length);

export function createIndexAllocator(): () => string {
  let length = 1;
  let offset = 0n;
  let capacity = INDEX_BASE;

  return () => {
    let value = offset++;
    let digits = '';
    for (let i = 0; i < length; i++) {
      digits = INDEX_DIGITS[Number(value % INDEX_BASE)] + digits;
      value /= INDEX_BASE;
    }
    // The prefix sorts each digit length after the previous one.
    const index = String.fromCharCode(96 + length) + digits;

    if (offset === capacity) {
      length++;
      offset = 0n;
      capacity *= INDEX_BASE;
    }
    return index;
  };
}

let nextStandaloneIndex = createIndexAllocator();

/**
 * Generate a random seed for roughness rendering
 */
function generateSeed(): number {
  return Math.floor(Math.random() * 2147483647);
}

/**
 * Generate version nonce
 */
function generateVersionNonce(): number {
  return Math.floor(Math.random() * 2147483647);
}

/**
 * Create base element properties
 */
export function createBaseElement(
  type: ExcalidrawElementBase['type'],
  x: number,
  y: number,
  width: number,
  height: number,
  options?: Partial<ExcalidrawElementBase>
): ExcalidrawElementBase {
  return {
    id: options?.id || nanoid(21),
    type,
    x,
    y,
    width,
    height,
    angle: options?.angle ?? 0,
    strokeColor: options?.strokeColor ?? DEFAULT_ELEMENT_STYLE.strokeColor,
    backgroundColor: options?.backgroundColor ?? DEFAULT_ELEMENT_STYLE.backgroundColor,
    fillStyle: options?.fillStyle ?? DEFAULT_ELEMENT_STYLE.fillStyle,
    strokeWidth: options?.strokeWidth ?? DEFAULT_ELEMENT_STYLE.strokeWidth,
    strokeStyle: options?.strokeStyle ?? DEFAULT_ELEMENT_STYLE.strokeStyle,
    roughness: options?.roughness ?? DEFAULT_ELEMENT_STYLE.roughness,
    opacity: options?.opacity ?? DEFAULT_ELEMENT_STYLE.opacity,
    groupIds: options?.groupIds ?? [],
    frameId: options?.frameId ?? null,
    index: options?.index ?? nextStandaloneIndex(),
    roundness: options?.roundness ?? null,
    seed: options?.seed ?? generateSeed(),
    version: options?.version ?? 1,
    versionNonce: options?.versionNonce ?? generateVersionNonce(),
    isDeleted: options?.isDeleted ?? false,
    boundElements: options?.boundElements ?? null,
    updated: options?.updated ?? Date.now(),
    link: options?.link ?? null,
    locked: options?.locked ?? false,
  };
}

/**
 * Reset the index counter (useful for testing)
 */
export function resetIndexCounter(): void {
  nextStandaloneIndex = createIndexAllocator();
}

// Re-export defaults
export { DEFAULT_ELEMENT_STYLE } from '../types/excalidraw.js';
