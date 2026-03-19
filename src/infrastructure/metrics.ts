import { getStore } from './persistence/index.js';

export interface Metrics {
  startupCount: number;
  lastStartupAt: string;
  lastStartupDurationMs: number;
  providerFetches: Record<string, { success: number; failure: number; totalMs: number }>;
  commandsExecuted: Record<string, number>;
  sttCalls: { success: number; failure: number; totalMs: number };
  ttsCalls: { success: number; failure: number; totalMs: number };
}

function getMetrics(): Metrics {
  const store = getStore();
  if (!store.data.preferences['metrics']) {
    store.data.preferences['metrics'] = {
      startupCount: 0,
      lastStartupAt: '',
      lastStartupDurationMs: 0,
      providerFetches: {},
      commandsExecuted: {},
      sttCalls: { success: 0, failure: 0, totalMs: 0 },
      ttsCalls: { success: 0, failure: 0, totalMs: 0 },
    };
  }
  return store.data.preferences['metrics'] as Metrics;
}

async function save(): Promise<void> {
  await getStore().write();
}

export async function trackStartup(durationMs: number): Promise<void> {
  const m = getMetrics();
  m.startupCount++;
  m.lastStartupAt = new Date().toISOString();
  m.lastStartupDurationMs = durationMs;
  await save();
}

export async function trackProviderFetch(providerId: string, success: boolean, durationMs: number): Promise<void> {
  const m = getMetrics();
  if (!m.providerFetches[providerId]) {
    m.providerFetches[providerId] = { success: 0, failure: 0, totalMs: 0 };
  }
  const p = m.providerFetches[providerId];
  if (success) p.success++; else p.failure++;
  p.totalMs += durationMs;
  await save();
}

export async function trackCommand(intentType: string): Promise<void> {
  const m = getMetrics();
  m.commandsExecuted[intentType] = (m.commandsExecuted[intentType] ?? 0) + 1;
  await save();
}

export async function trackSTT(success: boolean, durationMs: number): Promise<void> {
  const m = getMetrics();
  if (success) m.sttCalls.success++; else m.sttCalls.failure++;
  m.sttCalls.totalMs += durationMs;
  await save();
}

export async function trackTTS(success: boolean, durationMs: number): Promise<void> {
  const m = getMetrics();
  if (success) m.ttsCalls.success++; else m.ttsCalls.failure++;
  m.ttsCalls.totalMs += durationMs;
  await save();
}

export function getMetricsSnapshot(): Metrics {
  return { ...getMetrics() };
}
