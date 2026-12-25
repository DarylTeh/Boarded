/** Groups items under every key they are listed by, for lookups that would otherwise rescan. */
export function indexBy<T>(items: readonly T[], keysOf: (item: T) => (string | null)[]) {
  const index = new Map<string, T[]>();
  for (const item of items) {
    for (const key of new Set(keysOf(item))) {
      if (key === null) continue;
      const bucket = index.get(key);
      if (bucket) bucket.push(item);
      else index.set(key, [item]);
    }
  }
  return (key: string | null): T[] => (key === null ? [] : (index.get(key) ?? []));
}
