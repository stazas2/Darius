import { getStore } from '../persistence/index.js';

export async function getCached<T>(key: string): Promise<T | null> {
  const store = getStore();
  const entry = store.data.cache[key];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    delete store.data.cache[key];
    await store.write();
    return null;
  }
  return entry.data as T;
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
