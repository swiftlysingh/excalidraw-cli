/**
 * Image Exporter
 *
 * Exports Excalidraw files to SVG and PNG image formats.
 * Keeps `@excalidraw/utils` because it is still required for:
 * - `exportToSvg()` during SVG generation
 * - bundled font assets used by server-side SVG/PNG text rendering
 *
 * PNG export rasterizes the generated SVG with `@resvg/resvg-js`.
 */

import { parse, format } from 'node:path';
import { JSDOM } from 'jsdom';
import { withDOMPolyfill, getExcalidrawAssetDir } from './dom-polyfill.js';
import type {
  ExcalidrawArrow,
  ExcalidrawElement,
  ExcalidrawFile,
  ExcalidrawLine,
  ExcalidrawText,
} from '../types/excalidraw.js';

/**
 * Export options matching Excalidraw website capabilities
 */
export interface ExportOptions {
  /** Output format: 'svg' or 'png' */
  format: 'svg' | 'png';

  /** Whether to include the background in the export (default: true) */
  exportBackground?: boolean;

  /** Background color (default: from appState or '#ffffff') */
  viewBackgroundColor?: string;

  /** Export with dark mode (default: false) */
  dark?: boolean;

  /** Embed scene data into the exported image (default: false) */
  exportEmbedScene?: boolean;

  /** Padding around the exported content in pixels (default: 10) */
  padding?: number;

  /** Scale factor for PNG export (default: 1). Higher values = higher resolution */
  scale?: number;
}

/**
 * Default export options
 */
export const DEFAULT_EXPORT_OPTIONS: Required<ExportOptions> = {
  format: 'svg',
  exportBackground: true,
  viewBackgroundColor: '#ffffff',
  dark: false,
  exportEmbedScene: false,
  padding: 10,
  scale: 1,
};

/**
 * Merge user options with defaults, applying appState values where appropriate.
 *
 * Priority order (highest → lowest):
 * 1. Explicitly provided options
 * 2. Values from the file's `appState` (e.g. `viewBackgroundColor`)
 * 3. `DEFAULT_EXPORT_OPTIONS`
 *
 * @param file    - The Excalidraw file whose `appState` supplies fallback values.
 * @param options - Partial options supplied by the caller.
 * @returns Fully-resolved options with every field populated.
 */
function resolveOptions(file: ExcalidrawFile, options: ExportOptions): Required<ExportOptions> {
  return {
    ...DEFAULT_EXPORT_OPTIONS,
    ...options,
    // Use appState background color if available
    viewBackgroundColor:
      options.viewBackgroundColor ??
      file.appState?.viewBackgroundColor ??
      DEFAULT_EXPORT_OPTIONS.viewBackgroundColor,
  };
}

/**
 * Convert an Excalidraw file to an SVG string.
 *
 * Internally initialises the DOM polyfill (if not already done) and
 * delegates to `@excalidraw/utils.exportToSvg` for the actual rendering.
 * Console noise from font / Path2D warnings is suppressed during the call.
 *
 * @param file    - The Excalidraw file to convert.
 * @param options - Optional overrides for background, dark-mode, padding, etc.
 * @returns The rendered SVG markup as a string.
 */
export async function convertToSVG(
  file: ExcalidrawFile,
  options?: Partial<ExportOptions>
): Promise<string> {
  const opts = resolveOptions(file, { format: 'svg', ...options });
  return withExporterRuntime(() => renderSvg(file, opts));
}

/**
 * Get the directory containing @excalidraw/utils bundled font assets (TTF files).
 *
 * These are needed by resvg-js for text rendering since it doesn't
 * parse `@font-face` CSS from SVG — fonts must be provided via `fontDirs`.
 * The result is cached after the first call.
 *
 * @returns Absolute path to the assets directory.
 */
function getExcalidrawFontDir(): string {
  return getExcalidrawAssetDir();
}

/**
 * Convert an Excalidraw file to a PNG image buffer.
 *
 * Pipeline: Excalidraw → SVG (via {@link convertToSVG}) → PNG (via resvg-js).
 * The `scale` option controls the output resolution.
 *
 * Font rendering note: `@resvg/resvg-js` ignores `@font-face` CSS inside the
 * SVG, so bundled TTF font files are provided through the `fontDirs` option.
 *
 * @param file    - The Excalidraw file to convert.
 * @param options - Optional overrides for scale, background, dark-mode, etc.
 * @returns A Buffer containing the PNG image data.
 */
export async function convertToPNG(
  file: ExcalidrawFile,
  options?: Partial<ExportOptions>
): Promise<Buffer> {
  const opts = resolveOptions(file, { format: 'png', ...options });
  return withExporterRuntime(async () => {
    const svgString = await renderSvg(file, opts);
    const normalizedSvg = normalizeSvgForRasterization(svgString);
    const { Resvg } = await import('@resvg/resvg-js');

    const widthMatch = normalizedSvg.match(/width="([^"]+)"/);
    const naturalWidth = widthMatch ? parseFloat(widthMatch[1]) : 800;

    const scale = typeof opts.scale === 'number' && Number.isFinite(opts.scale) ? opts.scale : 1;
    const safeScale = Math.min(Math.max(scale, 0.1), 10);
    const scaledWidth = Math.max(1, Math.round(naturalWidth * safeScale));

    // resvg-js does not parse @font-face declarations from the SVG, so we
    // still need the packaged Excalidraw font files to keep text rendering sane.
    const fontDir = getExcalidrawFontDir();

    const resvg = new Resvg(normalizedSvg, {
      fitTo: {
        mode: 'width' as const,
        value: scaledWidth,
      },
      background: opts.exportBackground ? opts.viewBackgroundColor : undefined,
      font: {
        loadSystemFonts: false,
        fontDirs: [fontDir],
      },
    });

    const pngData = resvg.render();
    const pngBuffer = pngData.asPng();

    return Buffer.from(pngBuffer);
  });
}

/**
 * Normalize SVG output for rasterizers that do not fully support Excalidraw's
 * image `<symbol>` + `<use>` pattern. We only apply this to the PNG path so
 * raw SVG export stays identical to Excalidraw's browser-oriented markup.
 */
export function normalizeSvgForRasterization(svgString: string): string {
  if (!svgString.includes('<symbol')) return svgString;

  const dom = new JSDOM(svgString, { contentType: 'image/svg+xml' });
  const doc = dom.window.document;
  const root = doc.documentElement;

  if (!root || root.nodeName.toLowerCase() !== 'svg') {
    dom.window.close();
    return svgString;
  }

  const imageSymbols = new Map<string, Element>();

  for (const symbol of Array.from(doc.querySelectorAll('symbol[id]'))) {
    const id = symbol.getAttribute('id');
    const image = Array.from(symbol.children).find(
      (child) => child.tagName.toLowerCase() === 'image'
    );
    if (id && image) {
      imageSymbols.set(id, image);
    }
  }

  if (imageSymbols.size === 0) {
    dom.window.close();
    return svgString;
  }

  const touchedSymbolIds = new Set<string>();
  const passthroughAttributes = [
    'x',
    'y',
    'width',
    'height',
    'opacity',
    'transform',
    'style',
    'class',
    'clip-path',
    'mask',
    'filter',
    'preserveAspectRatio',
  ];

  for (const useEl of Array.from(doc.querySelectorAll('use'))) {
    const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href');
    if (!href?.startsWith('#')) {
      continue;
    }

    const image = imageSymbols.get(href.slice(1));
    if (!image) {
      continue;
    }

    const replacement = image.cloneNode(true) as Element;
    for (const attr of passthroughAttributes) {
      const value = useEl.getAttribute(attr);
      if (value !== null) {
        replacement.setAttribute(attr, value);
      }
    }

    useEl.replaceWith(replacement);
    touchedSymbolIds.add(href.slice(1));
  }

  for (const symbolId of touchedSymbolIds) {
    const stillReferenced = Array.from(doc.querySelectorAll('use')).some((useEl) => {
      const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href');
      return href === `#${symbolId}`;
    });

    if (stillReferenced) {
      continue;
    }

    const symbol = Array.from(doc.querySelectorAll('symbol[id]')).find(
      (candidate) => candidate.getAttribute('id') === symbolId
    );
    if (
      symbol?.parentElement?.childElementCount === 1 &&
      symbol.parentElement.tagName.toLowerCase() === 'defs'
    ) {
      symbol.parentElement.remove();
      continue;
    }

    symbol?.remove();
  }

  const normalized = root.outerHTML;
  dom.window.close();
  return normalized;
}

/**
 * Convert an Excalidraw file to the specified image format.
 *
 * This is the main entry-point that routes to {@link convertToSVG} or
 * {@link convertToPNG} based on `options.format`.
 *
 * @param file    - The Excalidraw file to convert.
 * @param options - Export options; `format` is required (`'svg'` | `'png'`).
 * @returns An SVG string when `format` is `'svg'`, or a PNG `Buffer` when `'png'`.
 */
export async function convertImage(
  file: ExcalidrawFile,
  options: ExportOptions
): Promise<string | Buffer> {
  if (options.format === 'png') {
    return convertToPNG(file, options);
  }
  return convertToSVG(file, options);
}

/**
 * Replace a file path's extension with a new one.
 *
 * If the path has no extension (no dot, or dot at position 0 like `.gitignore`),
 * the new extension is appended instead.
 *
 * @param filePath - The original file path (may include directories).
 * @param newExt   - The new extension **without** the leading dot (e.g. `'svg'`).
 * @returns The file path with its extension swapped.
 *
 * @example
 * swapExtension('diagram.excalidraw', 'png') // → 'diagram.png'
 * swapExtension('/tmp/out.json', 'svg')       // → '/tmp/out.svg'
 */
export function swapExtension(filePath: string, newExt: string): string {
  const parsed = parse(filePath);
  return format({ ...parsed, base: undefined, ext: `.${newExt}` });
}

async function withExporterRuntime<T>(callback: () => Promise<T>): Promise<T> {
  return withDOMPolyfill(async () => {
    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      const msg = String(args[0] || '');
      if (msg.includes('font-face') || msg.includes('Path2D')) return;
      originalConsoleError.apply(console, args);
    };

    try {
      return await callback();
    } finally {
      console.error = originalConsoleError;
    }
  });
}

async function renderSvg(file: ExcalidrawFile, opts: Required<ExportOptions>): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const utils = (await import('@excalidraw/utils')) as any;
  const exportToSvg = utils.exportToSvg as (opts: {
    data: {
      elements: unknown[];
      appState: Record<string, unknown>;
      files: Record<string, unknown> | null;
    };
    config?: {
      padding?: number;
      theme?: 'light' | 'dark';
      canvasBackgroundColor?: string | false;
    };
  }) => Promise<{ outerHTML: string }>;

  const appState = {
    ...file.appState,
    exportBackground: opts.exportBackground,
    exportPadding: opts.padding,
    viewBackgroundColor: opts.viewBackgroundColor,
    exportWithDarkMode: opts.dark,
    exportEmbedScene: opts.exportEmbedScene,
  };

  const svg = await exportToSvg({
    data: {
      elements: normalizeElementsForExport(file.elements) as unknown[],
      appState: appState as Record<string, unknown>,
      files: (file.files || {}) as Record<string, unknown>,
    },
    config: {
      padding: opts.padding,
      theme: opts.dark ? 'dark' : 'light',
      canvasBackgroundColor: opts.exportBackground
        ? opts.viewBackgroundColor
        : false,
    },
  });

  return svg.outerHTML;
}

function isLinearElement(element: ExcalidrawElement): element is ExcalidrawArrow | ExcalidrawLine {
  return element.type === 'arrow' || element.type === 'line';
}

function sizeFromPoints(points: Array<[number, number]>): { width: number; height: number } {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return {
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

function estimateTextBox(
  text: string,
  fontSize: number,
  lineHeight: number
): { width: number; height: number } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const maxLineLength = Math.max(1, ...lines.map((line) => line.length));
  return {
    width: maxLineLength * fontSize * 0.6,
    height: Math.max(1, lines.length) * fontSize * lineHeight,
  };
}

/**
 * Repair element boxes that confuse SVG export.
 *
 * Labelled arrows are masked with a hole the size of the bound text so the
 * line does not run through the label. Some files store a negative or
 * arrow-sized box on that text (angled arrows often inherit height; horizontal
 * arrows often inherit width). The hole then covers the stroke and only the
 * arrowheads remain. Restore linear width/height from points and give bound
 * labels a text-sized box, repairing each dimension independently.
 */
export function normalizeElementsForExport(
  elements: readonly ExcalidrawElement[]
): ExcalidrawElement[] {
  const live = elements.filter((element) => !element.isDeleted);
  const byId = new Map(live.map((element) => [element.id, element]));

  return live.map((element) => {
    if (isLinearElement(element) && element.points.length > 0) {
      const size = sizeFromPoints(element.points);
      if (element.width !== size.width || element.height !== size.height) {
        element = { ...element, width: size.width, height: size.height };
      }
    }

    if (element.type !== 'text') {
      return element;
    }

    const textElement = element as ExcalidrawText;
    const container = textElement.containerId ? byId.get(textElement.containerId) : undefined;
    const fontSize = textElement.fontSize || 20;
    const lineHeight = textElement.lineHeight || 1.25;
    const estimated = estimateTextBox(
      textElement.text || textElement.originalText || '',
      fontSize,
      lineHeight
    );
    const boundToLinear = Boolean(container && isLinearElement(container));
    let boundLinearHeight = 0;
    if (container && isLinearElement(container)) {
      boundLinearHeight =
        container.points.length > 0
          ? sizeFromPoints(container.points).height
          : Math.abs(container.height);
    }
    const needsWidthRepair =
      !Number.isFinite(textElement.width) ||
      textElement.width <= 0 ||
      (boundToLinear && textElement.width > estimated.width * 2);
    const needsHeightRepair =
      !Number.isFinite(textElement.height) ||
      textElement.height <= 0 ||
      (boundToLinear &&
        (textElement.height > estimated.height * 2 ||
          (boundLinearHeight > 0 && textElement.height >= boundLinearHeight)));

    if (!needsWidthRepair && !needsHeightRepair) {
      return textElement;
    }

    return {
      ...textElement,
      width: needsWidthRepair ? estimated.width : textElement.width,
      height: needsHeightRepair ? estimated.height : textElement.height,
    };
  });
}
