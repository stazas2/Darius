import fs from 'node:fs';
import path from 'node:path';
import { JSONFilePreset } from 'lowdb/node';
import type { Low } from 'lowdb';
import { createChildLogger } from '../logging/index.js';

export interface StoreData {
  cache: Record<string, { data: unknown; expiresAt: number }>;
  history: Array<{
    id: string;
    type: string;
    status: string;
    startedAt: string;
    finishedAt?: string;
    triggeredBy: string;
    errors: string[];
  }>;
  preferences: Record<string, unknown>;
}

const DEFAULT_DATA: StoreData = {
  cache: {},
  history: [],
  preferences: {},
};

let db: Low<StoreData> | null = null;

export async function initStore(dataDir: string): Promise<Low<StoreData>> {
  const log = createChildLogger('persistence');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'store.json');
  db = await JSONFilePreset<StoreData>(dbPath, DEFAULT_DATA);
  log.info({ path: dbPath }, 'Store initialized');
  return db;
}

export function getStore(): Low<StoreData> {
  if (!db) {
    throw new Error('Store not initialized. Call initStore() first.');
  }
  return db;
}
