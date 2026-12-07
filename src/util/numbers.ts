export function parseNonNegativeInteger(
  raw: string,
  name: string,
  syntax: 'digits' | 'number' | 'number-without-exponent' = 'digits'
): number {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (
    !trimmed ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    (syntax === 'digits' && !/^\d+$/.test(trimmed)) ||
    (syntax === 'number-without-exponent' && /^[+-]?[\d.]+e/i.test(trimmed))
  ) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return value;
}
