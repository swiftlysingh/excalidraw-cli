import { describe, it, expect } from 'vitest';
import { convertToSVG } from '../../../src/exporter/image-exporter.js';
import { createMinimalFile } from '../../helpers/fixtures.js';

describe('image exporter runtime safety', () => {
  it('restores console.error after SVG export', async () => {
    const originalConsoleError = console.error;
    const customConsoleError = (..._args: unknown[]) => undefined;
    console.error = customConsoleError;

    try {
      const svg = await convertToSVG(createMinimalFile());
      expect(svg).toContain('<svg');
      expect(console.error).toBe(customConsoleError);
    } finally {
      console.error = originalConsoleError;
    }
  }, 30000);
});
