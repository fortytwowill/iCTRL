/**
 * Small in-process TTL cache for configuration reads that are queried far
 * more often than they are written. Entries are keyed by their organisation
 * scope, invalidated explicitly on write, and expire on their own, so a
 * forgotten invalidation costs at most one TTL of staleness.
 *
 * The deployment is a single API process (the shipped Compose file), so process memory
 * is the whole cache domain. If the API ever scales horizontally, this must
 * become a shared store — the call sites would not change.
 */

const store = new Map<string, { value: unknown; expiresAt: number }>();

/** Returns the cached value for `key`, or loads it once and caches for `ttlMs`. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;
  const value = await load();
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

/** Drops every entry whose key starts with `prefix` — the write-side hook. */
export function invalidateCache(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}
