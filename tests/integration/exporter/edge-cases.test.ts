/**
 * Integration tests for edge cases and error handling in the image exporter.
 *
 * Covers format routing, real file exports, option priority, combined options,
 * consistency (deterministic output), deleted elements, and SVG structure.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { convertToSVG, convertToPNG } from '../../../src/exporter/image-exporter.js';
import type { ExcalidrawFile } from '../../../src/types/excalidraw.js';
import { createMinimalFile } from '../../helpers/fixtures.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..', '..', '..');

describe('edge cases and error handling', () => {
  describe('real excalidraw file export', () => {
    it('should export the example.excalidraw file to SVG', async () => {
      const examplePath = join(PROJECT_ROOT, 'example.excalidraw');
      const raw = readFileSync(examplePath, 'utf-8');
      const file: ExcalidrawFile = JSON.parse(raw);

      const svg = await convertToSVG(file);

      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      // The example file has many elements, so SVG should be substantial
      expect(svg.length).toBeGreaterThan(1000);
    }, 30000);

    it('should export the example.excalidraw file to PNG', async () => {
      const examplePath = join(PROJECT_ROOT, 'example.excalidraw');
      const raw = readFileSync(examplePath, 'utf-8');
      const file: ExcalidrawFile = JSON.parse(raw);

      const png = await convertToPNG(file);

      expect(Buffer.isBuffer(png)).toBe(true);
      expect(png.length).toBeGreaterThan(5000);
      // Verify PNG magic bytes
      expect(png[0]).toBe(0x89);
      expect(png[1]).toBe(0x50);
      expect(png[2]).toBe(0x4e);
      expect(png[3]).toBe(0x47);
    }, 30000);
  });

  describe('options priority', () => {
    it('should prefer explicit viewBackgroundColor over appState', async () => {
      const file = createMinimalFile();
      file.appState.viewBackgroundColor = '#aabbcc';

      const svg = await convertToSVG(file, {
        viewBackgroundColor: '#112233',
      });

      // The explicit option should win
      expect(svg).toContain('#112233');
    }, 30000);
  });

  describe('file with deleted elements', () => {
    it('should exclude deleted elements from the exported bounds', async () => {
      const file = createMinimalFile();
      const baselineSvg = await convertToSVG(file);
      file.elements.push({
        ...file.elements[0],
        id: 'deleted-distant-rect',
        x: 10000,
        y: 10000,
        isDeleted: true,
      });

      const svg = await convertToSVG(file);
      const bounds = (markup: string) => ({
        viewBox: markup.match(/viewBox="([^"]+)"/)?.[1],
        width: markup.match(/width="([^"]+)"/)?.[1],
        height: markup.match(/height="([^"]+)"/)?.[1],
      });

      const baselineBounds = bounds(baselineSvg);
      expect(Object.values(baselineBounds)).not.toContain(undefined);
      expect(bounds(svg)).toEqual(baselineBounds);
    }, 30000);
  });
});
