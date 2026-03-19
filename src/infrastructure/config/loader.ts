import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import dotenv from 'dotenv';
import { appConfigSchema, type AppConfig } from './schema.js';
import { ConfigError } from '../../core/errors/index.js';

const CONFIG_FILE_NAMES = ['config.yaml', 'config.yml'];

function findConfigFile(baseDir: string): string | null {
  for (const name of CONFIG_FILE_NAMES) {
    const filePath = path.join(baseDir, 'config', name);
    if (fs.existsSync(filePath)) return filePath;
  }
  return null;
}

function interpolateEnv(raw: string): string {
  return raw.replace(/\$\{(\w+)\}/g, (_, key: string) => process.env[key] ?? '');
}

function stripNulls(obj: unknown): unknown {
  if (obj === null || obj === undefined) return undefined;
  if (Array.isArray(obj)) return obj.map(stripNulls);
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== null && v !== undefined) {
        result[k] = stripNulls(v);
      }
    }
    return result;
  }
  return obj;
}

export function loadConfig(baseDir: string = process.cwd()): AppConfig {
  dotenv.config({ path: path.join(baseDir, '.env') });

  const configPath = findConfigFile(baseDir);
  let rawConfig: unknown = {};

  if (configPath) {
    const fileContent = fs.readFileSync(configPath, 'utf-8');
    const interpolated = interpolateEnv(fileContent);
    rawConfig = stripNulls(parseYaml(interpolated));
  }

  const result = appConfigSchema.safeParse(rawConfig);

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new ConfigError(`Invalid configuration:\n${issues}`, result.error);
  }

  return result.data;
}
