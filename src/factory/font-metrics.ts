/**
 * Font Metrics
 *
 * Measures text with glyph advance widths from Excalidraw's bundled fonts.
 * Excalidraw re-measures and re-wraps bound text against its container when a
 * scene loads, so layout must size containers from the same font metrics.
 */

import { closeSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { getExcalidrawAssetDir } from '../exporter/dom-polyfill.js';

// Excalidraw FONT_FAMILY ids. Helvetica (2) uses metric-compatible Liberation Sans.
const FONT_FILES: Record<number, string> = {
  1: 'Virgil.ttf',
  2: 'Liberation Sans.ttf',
  3: 'Cascadia Code.ttf',
  5: 'Excalifont.ttf',
  6: 'Nunito ExtraLight Medium.ttf',
  7: 'Lilita One.ttf',
  8: 'Comic Shanns Regular.ttf',
  9: 'Liberation Sans.ttf',
};

interface FontMetrics {
  unitsPerEm: number;
  /** Advance width in font units, or undefined when the font has no glyph. */
  advance(codePoint: number): number | undefined;
}

const fonts = new Map<string, FontMetrics | null>();

function glyphLookup(cmap: Buffer): (codePoint: number) => number {
  let format4 = -1;
  let format12 = -1;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const offset = cmap.readUInt32BE(8 + i * 8);
    if (platform !== 0 && platform !== 3) continue;
    const format = cmap.readUInt16BE(offset);
    if (format === 12) format12 = offset;
    if (format === 4) format4 = offset;
  }

  if (format12 >= 0) {
    const groups = cmap.readUInt32BE(format12 + 12);
    return (codePoint) => {
      let lo = 0;
      let hi = groups - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const at = format12 + 16 + mid * 12;
        const start = cmap.readUInt32BE(at);
        if (codePoint < start) hi = mid - 1;
        else if (codePoint > cmap.readUInt32BE(at + 4)) lo = mid + 1;
        else return cmap.readUInt32BE(at + 8) + codePoint - start;
      }
      return 0;
    };
  }

  if (format4 >= 0) {
    const segments = cmap.readUInt16BE(format4 + 6) / 2;
    const ends = format4 + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const rangeOffsets = deltas + segments * 2;
    return (codePoint) => {
      if (codePoint > 0xffff) return 0;
      for (let i = 0; i < segments; i++) {
        if (codePoint > cmap.readUInt16BE(ends + i * 2)) continue;
        const start = cmap.readUInt16BE(starts + i * 2);
        if (codePoint < start) return 0;
        const delta = cmap.readUInt16BE(deltas + i * 2);
        const rangeOffset = cmap.readUInt16BE(rangeOffsets + i * 2);
        if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
        const glyph = cmap.readUInt16BE(
          rangeOffsets + i * 2 + rangeOffset + (codePoint - start) * 2
        );
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
      }
      return 0;
    };
  }

  return () => 0;
}

/** Read only the tables needed for advances; Excalifont alone is over 20 MB. */
function loadFont(file: string): FontMetrics | null {
  let fd: number | undefined;
  try {
    fd = openSync(join(getExcalidrawAssetDir(), file), 'r');
    const read = (offset: number, length: number): Buffer => {
      const buffer = Buffer.alloc(length);
      readSync(fd!, buffer, 0, length, offset);
      return buffer;
    };
    const numTables = read(4, 2).readUInt16BE(0);
    const directory = read(12, numTables * 16);
    const tables = new Map<string, Buffer>();
    for (let i = 0; i < numTables; i++) {
      const tag = directory.toString('latin1', i * 16, i * 16 + 4);
      if (tag === 'head' || tag === 'hhea' || tag === 'hmtx' || tag === 'cmap') {
        tables.set(
          tag,
          read(directory.readUInt32BE(i * 16 + 8), directory.readUInt32BE(i * 16 + 12))
        );
      }
    }
    const [head, hhea, hmtx, cmap] = ['head', 'hhea', 'hmtx', 'cmap'].map((tag) => tables.get(tag));
    if (!head || !hhea || !hmtx || !cmap) return null;

    const lastMetric = hhea.readUInt16BE(34) - 1;
    const glyphOf = glyphLookup(cmap);
    return {
      unitsPerEm: head.readUInt16BE(18),
      advance(codePoint) {
        const glyph = glyphOf(codePoint);
        // Glyphs past numberOfHMetrics share the last advance width.
        return glyph === 0 ? undefined : hmtx.readUInt16BE(4 * Math.min(glyph, lastMetric));
      },
    };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * Width in pixels of the widest line, or undefined when the font is unavailable.
 * Characters the font lacks count as one em, since Excalidraw falls back to
 * wider fonts (CJK, emoji) for them.
 */
export function measureTextWidth(
  text: string,
  fontSize: number,
  fontFamily: number
): number | undefined {
  const file = FONT_FILES[fontFamily] ?? FONT_FILES[5];
  if (!fonts.has(file)) fonts.set(file, loadFont(file));
  const font = fonts.get(file);
  if (!font) return undefined;

  let widest = 0;
  for (const line of text.split('\n')) {
    let units = 0;
    for (const char of line) {
      units += font.advance(char.codePointAt(0)!) ?? font.unitsPerEm;
    }
    widest = Math.max(widest, units);
  }
  return (widest * fontSize) / font.unitsPerEm;
}
