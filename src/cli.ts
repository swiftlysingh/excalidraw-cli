#!/usr/bin/env node

/**
 * Excalidraw CLI
 *
 * Create Excalidraw flowcharts from DSL, JSON, or DOT input.
 */

import { Command } from 'commander';
import { readFileSync, writeFileSync } from 'fs';
import { parseDSL } from './parser/dsl-parser.js';
import { parseJSONString } from './parser/json-parser.js';
import { parseDOT } from './parser/dot-parser.js';
import { layoutGraph } from './layout/elk-layout.js';
import { generateExcalidraw, serializeExcalidraw } from './generator/excalidraw-generator.js';
import { convertImage, swapExtension } from './exporter/index.js';
import type { ExportOptions } from './exporter/index.js';
import type { ExcalidrawFile } from './types/excalidraw.js';
import type { FlowchartGraph, FlowDirection } from './types/dsl.js';

const program = new Command();
const packageMetadata = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf-8')
) as { version: string };

function imageFormatFromOutputPath(outputPath: string): 'png' | 'svg' | null {
  const lower = outputPath.toLowerCase();
  if (lower.endsWith('.png')) {
    return 'png';
  }
  if (lower.endsWith('.svg')) {
    return 'svg';
  }
  return null;
}

program
  .name('excalidraw-cli')
  .description('Create Excalidraw flowcharts from DSL, JSON, or DOT')
  .version(packageMetadata.version);

/**
 * Create command - main flowchart creation
 */
program
  .command('create')
  .description('Create an Excalidraw flowchart')
  .argument('[input]', 'Input file path (DSL, JSON, or DOT)')
  .option('-o, --output <file>', 'Output file path', 'flowchart.excalidraw')
  .option('-f, --format <type>', 'Input format: dsl, json, dot (default: dsl)', 'dsl')
  .option('--inline <input>', 'Inline DSL, JSON, or DOT string')
  .option('--stdin', 'Read input from stdin')
  .option('-d, --direction <dir>', 'Flow direction: TB, BT, LR, RL (default: TB)')
  .option('-s, --spacing <n>', 'Node spacing in pixels')
  .option('--verbose', 'Verbose output')
  .action(async (inputFile, options, command) => {
    try {
      const imageFormat = imageFormatFromOutputPath(options.output);
      if (imageFormat) {
        throw new Error(
          `create writes Excalidraw JSON, not ${imageFormat.toUpperCase()}. ` +
            `Use convert --format ${imageFormat} after create, or pass a .excalidraw output path.`
        );
      }

      let input: string;
      let format = options.format;
      const formatExplicitlySet = command.getOptionValueSource('format') === 'cli';

      // Get input from various sources
      if (options.inline) {
        input = options.inline;
      } else if (options.stdin) {
        input = readFileSync(0, 'utf-8'); // Read from stdin
      } else if (inputFile) {
        input = readFileSync(inputFile, 'utf-8');

        // Auto-detect format from file extension (only if --format not explicitly set)
        if (!formatExplicitlySet) {
          if (inputFile.endsWith('.json')) {
            format = 'json';
          } else if (inputFile.endsWith('.dot') || inputFile.endsWith('.gv')) {
            format = 'dot';
          }
        }
      } else {
        console.error('Error: No input provided. Use --inline, --stdin, or provide an input file.');
        process.exit(1);
      }

      if (options.verbose) {
        console.error(`Input format: ${format}`);
        console.error(`Input length: ${input.length} characters`);
      }

      if (!['dsl', 'json', 'dot'].includes(format)) {
        throw new Error('--format must be "dsl", "json", or "dot"');
      }

      // Parse input
      let graph: FlowchartGraph;
      if (format === 'json') {
        graph = parseJSONString(input);
      } else if (format === 'dot') {
        graph = parseDOT(input);
      } else {
        graph = parseDSL(input);
      }

      // Apply CLI options
      if (options.direction) {
        const dir = options.direction.toUpperCase() as FlowDirection;
        if (!['TB', 'BT', 'LR', 'RL'].includes(dir)) {
          throw new Error('--direction must be "TB", "BT", "LR", or "RL"');
        }
        graph.options.direction = dir;
      }
      if (options.spacing !== undefined) {
        if (options.spacing.trim() === '') {
          throw new Error('--spacing must be a non-negative integer');
        }
        const spacing = Number(options.spacing);
        if (!Number.isSafeInteger(spacing) || spacing < 0) {
          throw new Error('--spacing must be a non-negative integer');
        }
        graph.options.nodeSpacing = spacing;
      }

      if (options.verbose) {
        console.error(`Parsed ${graph.nodes.length} nodes and ${graph.edges.length} edges`);
        console.error(`Layout direction: ${graph.options.direction}`);
      }

      // Layout the graph
      const layoutedGraph = await layoutGraph(graph);

      if (options.verbose) {
        console.error(`Layout complete. Canvas size: ${layoutedGraph.width}x${layoutedGraph.height}`);
      }

      // Generate Excalidraw file
      const excalidrawFile = generateExcalidraw(layoutedGraph);
      const output = serializeExcalidraw(excalidrawFile);

      // Write output
      if (options.output === '-') {
        process.stdout.write(output);
      } else {
        writeFileSync(options.output, output, 'utf-8');
        console.log(`Created: ${options.output}`);
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

/**
 * Parse command - parse and validate input without generating
 */
program
  .command('parse')
  .description('Parse and validate input without generating output')
  .argument('<input>', 'Input file path')
  .option('-f, --format <type>', 'Input format: dsl, json, dot (default: dsl)', 'dsl')
  .action((inputFile, options, command) => {
    try {
      const input = readFileSync(inputFile, 'utf-8');
      let format = options.format;
      const formatExplicitlySet = command.getOptionValueSource('format') === 'cli';

      // Auto-detect format from file extension (only if --format not explicitly set)
      if (!formatExplicitlySet) {
        if (inputFile.endsWith('.json')) {
          format = 'json';
        } else if (inputFile.endsWith('.dot') || inputFile.endsWith('.gv')) {
          format = 'dot';
        }
      }

      if (!['dsl', 'json', 'dot'].includes(format)) {
        throw new Error('--format must be "dsl", "json", or "dot"');
      }

      // Parse input
      let graph: FlowchartGraph;
      if (format === 'json') {
        graph = parseJSONString(input);
      } else if (format === 'dot') {
        graph = parseDOT(input);
      } else {
        graph = parseDSL(input);
      }

      console.log('Parse successful!');
      console.log(`  Nodes: ${graph.nodes.length}`);
      console.log(`  Edges: ${graph.edges.length}`);
      console.log(`  Direction: ${graph.options.direction}`);
      console.log('\nNodes:');
      for (const node of graph.nodes) {
        console.log(`  - [${node.type}] ${node.label}`);
      }
      console.log('\nEdges:');
      for (const edge of graph.edges) {
        const sourceNode = graph.nodes.find((n) => n.id === edge.source);
        const targetNode = graph.nodes.find((n) => n.id === edge.target);
        const label = edge.label ? ` "${edge.label}"` : '';
        console.log(`  - ${sourceNode?.label} ->${label} ${targetNode?.label}`);
      }
    } catch (error) {
      console.error('Parse error:', error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

/**
 * Convert command - convert an existing .excalidraw file to PNG or SVG
 */
program
  .command('convert')
  .description('Convert an existing .excalidraw file to PNG or SVG')
  .argument('<input>', 'Input .excalidraw file path')
  .requiredOption('-f, --format <format>', 'Export format: png or svg')
  .option('-o, --output <file>', 'Output file path (default: input file with swapped extension)')
  .option('--export-background', 'Include background in export (default: true)')
  .option('--no-export-background', 'Exclude background from export')
  .option('--background-color <color>', 'Background color (default: scene background, then #ffffff)')
  .option('--dark', 'Export with dark mode')
  .option('--embed-scene', 'Embed scene data in exported image')
  .option('--padding <n>', 'Padding around content in pixels', '10')
  .option('--scale <n>', 'Scale factor for PNG export (clamped to 0.1-10)', '1')
  .option('--verbose', 'Verbose output')
  .action(async (inputFile, options) => {
    try {
      const format = options.format.toLowerCase();
      if (format !== 'png' && format !== 'svg') {
        console.error('Error: --format must be "png" or "svg"');
        process.exit(1);
      }

      // Read the .excalidraw file
      const rawInput = readFileSync(inputFile, 'utf-8');
      const excalidrawFile: ExcalidrawFile = JSON.parse(rawInput);

      if (options.verbose) {
        console.log(`Input: ${inputFile}`);
        console.log(`Elements: ${excalidrawFile.elements?.length || 0}`);
        console.log(`Files: ${Object.keys(excalidrawFile.files || {}).length}`);
      }

      const padding = Number(options.padding);
      if (options.padding.trim() === '' || !Number.isSafeInteger(padding) || padding < 0) {
        console.error('Error: --padding must be a non-negative integer');
        process.exit(1);
      }

      const scale = Number(options.scale);
      if (!Number.isFinite(scale) || scale <= 0) {
        console.error('Error: --scale must be a positive number');
        process.exit(1);
      }

      const exportOpts: ExportOptions = {
        format: format as 'png' | 'svg',
        exportBackground: options.exportBackground !== false,
        viewBackgroundColor: options.backgroundColor,
        dark: options.dark || false,
        exportEmbedScene: options.embedScene || false,
        padding,
        scale,
      };

      const outputPath = options.output || swapExtension(inputFile, format);

      if (options.verbose) {
        console.log(`Exporting as ${format.toUpperCase()} to ${outputPath}...`);
      }

      const result = await convertImage(excalidrawFile, exportOpts);

      if (typeof result === 'string') {
        writeFileSync(outputPath, result, 'utf-8');
      } else {
        writeFileSync(outputPath, result);
      }

      console.log(`Exported: ${outputPath}`);
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Parse arguments and run
program.parse();
