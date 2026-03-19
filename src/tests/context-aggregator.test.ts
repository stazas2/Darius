import { describe, it, expect, vi } from 'vitest';
import pino from 'pino';
import { ContextAggregator } from '../modules/providers/context-aggregator.js';
import type { ContextProvider, ProviderResult } from '../core/contracts/provider.js';
import type { Task } from '../core/domain/task.js';
import type { WeatherSnapshot } from '../core/domain/weather.js';
import { initLogger } from '../infrastructure/logging/index.js';
import { initStore } from '../infrastructure/persistence/index.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// Initialize logger for tests
const testConfig = { language: 'ru' as const, dataDir: '', logging: { level: 'silent' as const, pretty: false }, providers: {} };

function makeMockProvider<T>(data: T): ContextProvider<T> {
  return {
    id: 'mock',
    name: 'Mock',
    isEnabled: () => true,
    fetch: vi.fn(async () => ({
      data,
      fromCache: false,
      fetchedAt: new Date(),
      warnings: [],
    })),
  };
}

function makeFailingProvider<T>(): ContextProvider<T> {
  return {
    id: 'failing',
    name: 'Failing',
    isEnabled: () => true,
    fetch: vi.fn(async () => { throw new Error('Network error'); }),
  };
}

function makeDisabledProvider<T>(): ContextProvider<T> {
  return {
    id: 'disabled',
    name: 'Disabled',
    isEnabled: () => false,
    fetch: vi.fn(),
  };
}

describe('ContextAggregator', () => {
  let tmpDir: string;

  beforeAll(async () => {
    initLogger(testConfig);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'darius-test-'));
    await initStore(tmpDir);
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('aggregates data from all providers', async () => {
    const tasks: Task[] = [{ id: '1', source: 'notion', title: 'Test', status: 'todo', tags: [] }];
    const weather: WeatherSnapshot = { temperatureC: 10, condition: 'Clear', fetchedAt: new Date(), source: 'test' };

    const agg = new ContextAggregator({
      tasks: makeMockProvider(tasks),
      weather: makeMockProvider(weather),
    });

    const ctx = await agg.aggregate();
    expect(ctx.tasks).toHaveLength(1);
    expect(ctx.weather?.temperatureC).toBe(10);
    expect(ctx.meetings).toHaveLength(0);
    expect(ctx.warnings).toHaveLength(0);
  });

  it('handles provider failure gracefully', async () => {
    const agg = new ContextAggregator({
      tasks: makeFailingProvider(),
      weather: makeMockProvider({ temperatureC: 5, condition: 'Rain', fetchedAt: new Date(), source: 'test' }),
    });

    const ctx = await agg.aggregate();
    expect(ctx.tasks).toHaveLength(0);
    expect(ctx.weather?.temperatureC).toBe(5);
    expect(ctx.warnings.length).toBeGreaterThan(0);
    expect(ctx.warnings[0]).toContain('tasks');
  });

  it('skips disabled providers', async () => {
    const disabledTasks = makeDisabledProvider<Task[]>();
    const agg = new ContextAggregator({
      tasks: disabledTasks,
    });

    const ctx = await agg.aggregate();
    expect(ctx.tasks).toHaveLength(0);
    expect(disabledTasks.fetch).not.toHaveBeenCalled();
  });

  it('works with no providers configured', async () => {
    const agg = new ContextAggregator({});
    const ctx = await agg.aggregate();
    expect(ctx.tasks).toHaveLength(0);
    expect(ctx.meetings).toHaveLength(0);
    expect(ctx.weather).toBeNull();
    expect(ctx.warnings).toHaveLength(0);
  });
});
