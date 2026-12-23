/**
 * Small recency-ordered bounded maps used by the plugin's session caches.
 *
 * @packageDocumentation
 */

/**
 * Records an entry as the newest and evicts the oldest entries past the limit.
 *
 * Existing entries are removed before insertion so the map's iteration order
 * stays a recency order rather than an insertion order.
 *
 * @param map - The map to update
 * @param key - The entry key
 * @param value - The entry value
 * @param limit - Maximum number of entries kept in the map
 * @typeParam K - Type of the map keys
 * @typeParam V - Type of the map values
 */
export function rememberRecent<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  limit: number
): void {
  map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

/**
 * Moves an existing entry to the newest position without changing its value.
 *
 * @param map - The map to update
 * @param key - The entry key to touch
 * @typeParam K - Type of the map keys
 * @typeParam V - Type of the map values
 */
export function touchRecent<K, V>(map: Map<K, V>, key: K): void {
  const value = map.get(key);
  if (value === undefined) return;
  map.delete(key);
  map.set(key, value);
}
