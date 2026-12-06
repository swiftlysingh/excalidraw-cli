/**
 * Parse user-supplied text as a non-negative integer, or throw naming `name`.
 *
 * `parseInt` and `Number` each accept some invalid text ("12px", "", "1e3",
 * "NaN") and produce NaN, which serializes to `null` coordinates. Every place
 * that reads an integer from CLI flags or DSL directives goes through here.
 */
export function parseNonNegativeInteger(raw: string, name: string): number {
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(value)) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  return value;
}
