/**
 * Integration tests for SVG export.
 *
 * Validates that {@link convertToSVG} produces well-formed SVG strings
 * and that background, dark-mode, and padding options are applied correctly.
 */

import { describe, it, expect } from 'vitest';
import { convertToSVG } from '../../../src/exporter/image-exporter.js';
import { createMinimalFile, createFileWithBackground } from '../../helpers/fixtures.js';

describe('convertToSVG', () => {
  describe('background options', () => {
    it('should respect custom background color from appState', async () => {
      const file = createFileWithBackground('#ff6600');
      const svg = await convertToSVG(file);

      expect(svg).toContain('#ff6600');
    }, 30000);
  });

  describe('padding', () => {
    it('should produce wider SVG with larger padding', async () => {
      const file = createMinimalFile();
      const svgSmallPad = await convertToSVG(file, { padding: 5 });
      const svgLargePad = await convertToSVG(file, { padding: 100 });

      // Extract width values
      const widthSmall = parseFloat(svgSmallPad.match(/width="([\d.]+)"/)?.[1] || '0');
      const widthLarge = parseFloat(svgLargePad.match(/width="([\d.]+)"/)?.[1] || '0');

      // Larger padding should produce larger SVG dimensions
      expect(widthLarge).toBeGreaterThan(widthSmall);
    }, 30000);
  });
});
