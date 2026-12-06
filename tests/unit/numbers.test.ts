import { describe, it, expect } from 'vitest';
import { parseNonNegativeInteger } from '../../src/util/numbers.js';

describe('parseNonNegativeInteger', () => {
  it.each([
    ['0', 0],
    ['42', 42],
    [' 7 ', 7],
  ])('accepts %j', (raw, expected) => {
    expect(parseNonNegativeInteger(raw, '--n')).toBe(expected);
  });

  it.each(['', '  ', '12px', '-1', '1.5', '1e3', '0x10', 'NaN', '9007199254740992'])(
    'rejects %j and names the option',
    (raw) => {
      expect(() => parseNonNegativeInteger(raw, '--n')).toThrow(
        '--n must be a non-negative integer'
      );
    }
  );
});
