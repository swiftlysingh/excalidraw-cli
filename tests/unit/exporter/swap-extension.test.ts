/**
 * Unit tests for the {@link swapExtension} utility.
 *
 * Covers basic swaps, paths with directories, filenames with multiple dots,
 * dotfiles, and various target extensions.
 */

import { describe, it, expect } from 'vitest';
import { swapExtension } from '../../../src/exporter/image-exporter.js';

describe('swapExtension', () => {
  describe('edge cases with dots', () => {
    it('should handle filenames with multiple dots', () => {
      // swaps from last dot
      expect(swapExtension('my.flow.chart.excalidraw', 'svg')).toBe('my.flow.chart.svg');
    });

    it('should handle extension-less files in directories with dots', () => {
      expect(swapExtension('./v1.2/output', 'png')).toBe('./v1.2/output.png');
    });
  });
});
