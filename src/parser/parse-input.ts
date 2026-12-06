import type { FlowchartGraph } from '../types/dsl.js';
import { parseDSL } from './dsl-parser.js';
import { parseJSONString } from './json-parser.js';
import { parseDOT } from './dot-parser.js';

const PARSERS = {
  dsl: parseDSL,
  json: parseJSONString,
  dot: parseDOT,
} as const satisfies Record<string, (input: string) => FlowchartGraph>;

export type InputFormat = keyof typeof PARSERS;

export const INPUT_FORMATS = Object.keys(PARSERS) as InputFormat[];

export function isInputFormat(value: string): value is InputFormat {
  return Object.hasOwn(PARSERS, value);
}

export function parseInput(input: string, format: InputFormat): FlowchartGraph {
  return PARSERS[format](input);
}

export function inputFormatFromPath(path: string): InputFormat | null {
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.dot') || path.endsWith('.gv')) return 'dot';
  return null;
}
