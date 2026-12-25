/** Deterministic 64-bit id (two FNV-1a passes) from the given parts. Not for security. */
export function stableId(prefix: string, ...parts: (string | null)[]): string {
  const input = JSON.stringify(parts);
  const hash = (seed: number) => {
    let h = seed;
    for (let i = 0; i < input.length; i++) h = Math.imul(h ^ input.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  return `${prefix}_${hash(0x811c9dc5)}${hash(0x01234567)}`;
}
