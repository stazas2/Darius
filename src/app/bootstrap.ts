import path from 'node:path';
import { loadConfig, type AppConfig } from '../infrastructure/config/index.js';
import { initLogger } from '../infrastructure/logging/index.js';
import { initStore } from '../infrastructure/persistence/index.js';
import { LifecycleManager } from './lifecycle.js';
import type pino from 'pino';

export interface AppContext {
  config: AppConfig;
  logger: pino.Logger;
  lifecycle: LifecycleManager;
}

export async function bootstrap(baseDir?: string): Promise<AppContext> {
  const root = baseDir ?? process.cwd();

  // 1. Load config
  const config = loadConfig(root);

  // 2. Init logger
  const logger = initLogger(config);
  logger.info('Darius starting...');

  // 3. Init lifecycle
  const lifecycle = new LifecycleManager(logger);
  lifecycle.transition('initializing');
  lifecycle.registerProcessHandlers();

  // 4. Init persistence
  const dataDir = path.resolve(root, config.dataDir);
  await initStore(dataDir);
  lifecycle.onShutdown(() => {
    logger.info('Persistence flushed');
  });

  // 5. Ready
  lifecycle.transition('ready');
  logger.info('Darius ready');

  return { config, logger, lifecycle };
}
