import { getStore } from '../persistence/index.js';

export interface CacheResult<T> {
  data: T;
  isStale: boolean;
}

/**
 * Get cached data. Returns null if not found.
 * If expired but within staleGraceMs, returns data marked as stale.
 */
export async function getCached<T>(key: string, staleGraceMs: number = 0): Promise<CacheResult<T> | null> {
  const store = getStore();
  const entry = store.data.cache[key];
  if (!entry) return null;

  const now = Date.now();

  if (now <= entry.expiresAt) {
    return { data: entry.data as T, isStale: false };
  }

  // Stale-while-revalidate: return stale data if within grace period
  if (staleGraceMs > 0 && now <= entry.expiresAt + staleGraceMs) {
    return { data: entry.data as T, isStale: true };
  }

  // Fully expired
  delete store.data.cache[key];
  await store.write();
  return null;
}

export async function setCache<T>(key: string, data: T, ttlMs: number): Promise<void> {
  const store = getStore();
  store.data.cache[key] = {
    data,
    expiresAt: Date.now() + ttlMs,
  };
  await store.write();
}

export async function clearCache(): Promise<void> {
  const store = getStore();
  store.data.cache = {};
  await store.write();
}
