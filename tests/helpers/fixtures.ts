/**
 * Test helpers for exporter tests.
 * Provides minimal valid ExcalidrawFile fixtures.
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { ExcalidrawFile } from '../../src/types/excalidraw.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEST_ROOT = join(__dirname, '..');

/**
 * Create a minimal ExcalidrawFile with a single rectangle element.
 * Suitable for basic export tests.
 */
export function createMinimalFile(): ExcalidrawFile {
  return {
    type: 'excalidraw',
    version: 2,
    source: 'test',
    elements: [
      {
        id: 'test-rect-1',
        type: 'rectangle',
        x: 100,
        y: 100,
        width: 200,
        height: 100,
        angle: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: 'a0',
        roundness: { type: 3 },
        seed: 12345,
        version: 1,
        versionNonce: 1,
        isDeleted: false,
        boundElements: null,
        updated: Date.now(),
        link: null,
        locked: false,
      },
    ],
    appState: {
      gridSize: 20,
      gridStep: 5,
      gridModeEnabled: false,
      viewBackgroundColor: '#ffffff',
      lockedMultiSelections: {},
    },
    files: {},
  };
}

/**
 * Create an ExcalidrawFile with custom background color.
 */
export function createFileWithBackground(color: string): ExcalidrawFile {
  const file = createMinimalFile();
  file.appState.viewBackgroundColor = color;
  return file;
}

/**
 * Labeled angled arrow whose bound text inherited a negative, arrow-sized height.
 * Matches the scene from https://github.com/swiftlysingh/excalidraw-cli/issues/31.
 */
export function createLabeledAngledArrowFile(): ExcalidrawFile {
  return {
    type: 'excalidraw',
    version: 2,
    source: 'test',
    elements: [
      {
        id: 'a',
        type: 'rectangle',
        x: 100,
        y: 400,
        width: 200,
        height: 100,
        angle: 0,
        strokeColor: '#4a9eed',
        backgroundColor: '#1e3a5f',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: 'a0',
        roundness: { type: 3 },
        seed: 1,
        version: 1,
        versionNonce: 1,
        isDeleted: false,
        boundElements: null,
        updated: 1,
        link: null,
        locked: false,
      },
      {
        id: 'b',
        type: 'rectangle',
        x: 500,
        y: 100,
        width: 200,
        height: 100,
        angle: 0,
        strokeColor: '#f59e0b',
        backgroundColor: '#5c3d1a',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: 'a1',
        roundness: { type: 3 },
        seed: 2,
        version: 1,
        versionNonce: 2,
        isDeleted: false,
        boundElements: null,
        updated: 1,
        link: null,
        locked: false,
      },
      {
        id: 'ab',
        type: 'arrow',
        x: 300,
        y: 450,
        width: 200,
        height: -300,
        angle: 0,
        strokeColor: '#4a9eed',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: 'a2',
        roundness: { type: 2 },
        seed: 3,
        version: 1,
        versionNonce: 3,
        isDeleted: false,
        boundElements: [{ id: 'label', type: 'text' }],
        updated: 1,
        link: null,
        locked: false,
        points: [
          [0, 0],
          [100, -150],
          [200, -300],
        ],
        lastCommittedPoint: null,
        startBinding: null,
        endBinding: null,
        startArrowhead: null,
        endArrowhead: 'arrow',
        elbowed: false,
      },
      {
        id: 'label',
        type: 'text',
        x: 350,
        y: 280,
        width: 100,
        height: -320,
        angle: 0,
        strokeColor: '#a0a0a0',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        groupIds: [],
        frameId: null,
        index: 'a3',
        roundness: null,
        seed: 4,
        version: 1,
        versionNonce: 4,
        isDeleted: false,
        boundElements: null,
        updated: 1,
        link: null,
        locked: false,
        text: 'Request',
        fontSize: 16,
        fontFamily: 5,
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: 'ab',
        originalText: 'Request',
        autoResize: true,
        lineHeight: 1.25,
      },
    ],
    appState: {
      gridSize: 20,
      gridStep: 5,
      gridModeEnabled: false,
      viewBackgroundColor: '#ffffff',
      lockedMultiSelections: {},
    },
    files: {},
  };
}

/**
 * Load an Excalidraw fixture from the tests/fixtures directory.
 */
export function loadExcalidrawFixture(name: string): ExcalidrawFile {
  const filePath = join(TEST_ROOT, 'fixtures', name);
  return JSON.parse(readFileSync(filePath, 'utf-8')) as ExcalidrawFile;
}
