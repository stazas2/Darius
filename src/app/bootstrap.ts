import path from 'node:path';
import { loadConfig, type AppConfig } from '../infrastructure/config/index.js';
import { initLogger } from '../infrastructure/logging/index.js';
import { initStore } from '../infrastructure/persistence/index.js';
import { LifecycleManager } from './lifecycle.js';
import { InstanceGuard } from './startup/instance-guard.js';
import type pino from 'pino';

export interface BootstrapOptions {
  singleInstance?: boolean;
}

export interface AppContext {
  config: AppConfig;
  logger: pino.Logger;
  lifecycle: LifecycleManager;
  startupDurationMs: number;
}

export async function bootstrap(baseDir?: string, options?: BootstrapOptions): Promise<AppContext> {
  const startTime = performance.now();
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

  // 5. Single instance guard (for long-running modes)
  if (options?.singleInstance) {
    const guard = new InstanceGuard(dataDir);
    if (!guard.acquire()) {
      logger.error('Another instance is already running. Exiting.');
      process.exit(1);
    }
    lifecycle.onShutdown(() => guard.release());
  }

  // 6. Track metrics & ready
  lifecycle.transition('ready');
  const startupDurationMs = Math.round(performance.now() - startTime);
  logger.info({ startupDurationMs }, 'Darius ready');

  try {
    const { trackStartup } = await import('../infrastructure/metrics.js');
    await trackStartup(startupDurationMs);
  } catch { /* metrics are best-effort */ }

  return { config, logger, lifecycle, startupDurationMs };
}
