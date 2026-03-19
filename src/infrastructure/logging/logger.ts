import pino from 'pino';
import type { AppConfig } from '../config/index.js';

let rootLogger: pino.Logger | null = null;

export function initLogger(config: AppConfig): pino.Logger {
  const transport = config.logging.pretty
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } }
    : undefined;

  rootLogger = pino({
    level: config.logging.level,
    transport,
  });

  return rootLogger;
}

export function getLogger(): pino.Logger {
  if (!rootLogger) {
    throw new Error('Logger not initialized. Call initLogger() first.');
  }
  return rootLogger;
}

export function createChildLogger(module: string): pino.Logger {
  return getLogger().child({ module });
}
