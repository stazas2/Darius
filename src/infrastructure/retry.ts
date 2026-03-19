import { createChildLogger } from './logging/index.js';

export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

const DEFAULTS: RetryOptions = {
  maxAttempts: 3,
  baseDelayMs: 500,
  maxDelayMs: 5000,
};

export async function withRetry<T>(
  fn: () => Promise<T>,
  label: string,
  options?: Partial<RetryOptions>,
): Promise<T> {
  const opts = { ...DEFAULTS, ...options };
  const log = createChildLogger('retry');
  let lastError: unknown;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);

      if (attempt === opts.maxAttempts) {
        log.error({ label, attempt, err: msg }, 'All retry attempts exhausted');
        break;
      }

      const delay = Math.min(opts.baseDelayMs * Math.pow(2, attempt - 1), opts.maxDelayMs);
      log.warn({ label, attempt, nextIn: delay, err: msg }, 'Retrying');
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  throw lastError;
}
