import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { initLogger } from '../infrastructure/logging/index.js';
import { initStore } from '../infrastructure/persistence/index.js';
import { BriefingGenerator } from '../modules/briefing/briefing-generator.js';
import { ContextAggregator } from '../modules/providers/context-aggregator.js';
import { CommandRouter } from '../modules/commands/router.js';
import { CommandHandler } from '../modules/commands/handler.js';
import type { ContextProvider, ProviderResult } from '../core/contracts/provider.js';
import type { Task } from '../core/domain/task.js';
import type { Meeting } from '../core/domain/meeting.js';
import type { WeatherSnapshot } from '../core/domain/weather.js';
import type { SystemInfo } from '../modules/providers/system/system-provider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const testConfig = {
  language: 'ru' as const,
  dataDir: '',
  logging: { level: 'silent' as const, pretty: false },
  providers: {},
};

// Load fixtures
const wttrFixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/wttr-response.json'), 'utf-8'));
const notionFixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/notion-response.json'), 'utf-8'));

function makeSystemInfo(): SystemInfo {
  return {
    currentTime: new Date('2026-03-19T09:00:00'),
    dayOfWeek: 'Thursday',
    dayOfWeekRu: 'четверг',
    hostname: 'test-pc',
    username: 'testuser',
    isOnline: true,
  };
}

// Provider that returns fixture data
function fixtureWeatherProvider(): ContextProvider<WeatherSnapshot> {
  const current = wttrFixture.current_condition[0];
  return {
    id: 'weather',
    name: 'Weather Fixture',
    isEnabled: () => true,
    fetch: async (): Promise<ProviderResult<WeatherSnapshot>> => ({
      data: {
        temperatureC: parseInt(current.temp_C),
        condition: current.lang_ru[0].value,
        windKph: parseInt(current.windspeedKmph),
        fetchedAt: new Date(),
        source: 'fixture',
      },
      fromCache: false,
      fetchedAt: new Date(),
      warnings: [],
    }),
  };
}

function fixtureTaskProvider(): ContextProvider<Task[]> {
  const tasks: Task[] = notionFixture.results.map((page: Record<string, unknown>) => {
    const props = (page as { properties: Record<string, unknown> }).properties;
    const titleProp = props['Name'] as { title: Array<{ plain_text: string }> };
    const statusProp = props['Status'] as { status: { name: string } };
    const priorityProp = props['Priority'] as { select: { name: string } | null };

    let status: Task['status'] = 'todo';
    const sn = statusProp.status.name.toLowerCase();
    if (sn.includes('progress')) status = 'in_progress';
    if (sn.includes('done')) status = 'done';

    let priority: Task['priority'] = undefined;
    const pn = priorityProp.select?.name?.toLowerCase() ?? '';
    if (pn.includes('high')) priority = 'high';
    if (pn.includes('medium')) priority = 'medium';

    return {
      id: (page as { id: string }).id,
      source: 'notion' as const,
      title: titleProp.title[0].plain_text,
      status,
      priority,
      tags: [],
      url: (page as { url: string | null }).url ?? undefined,
    };
  });

  return {
    id: 'notion',
    name: 'Notion Fixture',
    isEnabled: () => true,
    fetch: async (): Promise<ProviderResult<Task[]>> => ({
      data: tasks,
      fromCache: false,
      fetchedAt: new Date(),
      warnings: [],
    }),
  };
}

function fixtureMeetingProvider(): ContextProvider<Meeting[]> {
  const meetings: Meeting[] = [
    {
      id: 'meeting-001',
      title: 'Standup',
      startAt: new Date('2026-03-19T10:00:00'),
      endAt: new Date('2026-03-19T10:30:00'),
      location: 'Zoom',
      source: 'fixture',
    },
    {
      id: 'meeting-002',
      title: 'Sprint Review',
      startAt: new Date('2026-03-19T14:00:00'),
      endAt: new Date('2026-03-19T15:00:00'),
      source: 'fixture',
    },
  ];

  return {
    id: 'calendar',
    name: 'Calendar Fixture',
    isEnabled: () => true,
    fetch: async (): Promise<ProviderResult<Meeting[]>> => ({
      data: meetings,
      fromCache: false,
      fetchedAt: new Date(),
      warnings: [],
    }),
  };
}

describe('Integration: full briefing pipeline', () => {
  let tmpDir: string;

  beforeAll(async () => {
    initLogger(testConfig);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'darius-int-'));
    await initStore(tmpDir);
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('aggregates all providers and generates briefing', async () => {
    const aggregator = new ContextAggregator({
      tasks: fixtureTaskProvider(),
      meetings: fixtureMeetingProvider(),
      weather: fixtureWeatherProvider(),
    });

    const context = await aggregator.aggregate();
    expect(context.tasks).toHaveLength(3);
    expect(context.meetings).toHaveLength(2);
    expect(context.weather).not.toBeNull();
    expect(context.warnings).toHaveLength(0);

    const generator = new BriefingGenerator();
    const briefing = generator.generate(context, makeSystemInfo());

    expect(briefing.greeting).toBe('Доброе утро');
    expect(briefing.tasksSummary.total).toBe(2); // excludes done
    expect(briefing.tasksSummary.urgent).toBe(1); // high priority
    expect(briefing.meetingsSummary.total).toBe(2);
    expect(briefing.meetingsSummary.nextMeeting).toContain('Standup');
    expect(briefing.weatherText).toContain('12°C');
    expect(briefing.tasksSummary.notStarted).toHaveLength(1);
    expect(briefing.tasksSummary.inProgress).toHaveLength(1);
    expect(briefing.speechText).toContain('не начата');
    expect(briefing.speechText).toContain('в процессе');
    expect(briefing.speechText).toContain('2 встречи');
  });

  it('handles partial provider failure gracefully', async () => {
    const failingWeather: ContextProvider<WeatherSnapshot> = {
      id: 'weather',
      name: 'Broken',
      isEnabled: () => true,
      fetch: async () => { throw new Error('API timeout'); },
    };

    const aggregator = new ContextAggregator({
      tasks: fixtureTaskProvider(),
      weather: failingWeather,
    });

    const context = await aggregator.aggregate();
    expect(context.tasks).toHaveLength(3);
    expect(context.weather).toBeNull();
    expect(context.warnings).toHaveLength(1);
    expect(context.warnings[0]).toContain('weather');
  });
});

describe('Integration: command → response pipeline', () => {
  let tmpDir: string;

  beforeAll(async () => {
    initLogger(testConfig);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'darius-int2-'));
    await initStore(tmpDir);
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('routes text command and returns weather response', async () => {
    const ctx = {
      config: testConfig,
      logger: pino({ level: 'silent' }),
      lifecycle: {} as never,
      startupDurationMs: 0,
    };

    const handler = new CommandHandler(ctx as never, {
      weather: () => fixtureWeatherProvider(),
      tasks: () => fixtureTaskProvider(),
      meetings: () => fixtureMeetingProvider(),
    });

    const router = new CommandRouter();
    const intent = router.route('какая погода?');
    expect(intent.type).toBe('get_weather');

    const result = await handler.handle(intent);
    expect(result.text).toContain('12°C');
  });

  it('routes task command and returns task summary', async () => {
    const ctx = {
      config: testConfig,
      logger: pino({ level: 'silent' }),
      lifecycle: {} as never,
      startupDurationMs: 0,
    };

    const handler = new CommandHandler(ctx as never, {
      tasks: () => fixtureTaskProvider(),
      meetings: () => fixtureMeetingProvider(),
      weather: () => fixtureWeatherProvider(),
    });

    const router = new CommandRouter();
    const intent = router.route('какие задачи на сегодня?');
    const result = await handler.handle(intent);
    expect(result.text).toContain('Не начаты');
    expect(result.text).toContain('В процессе');
  });

  it('handles unknown command gracefully', async () => {
    const ctx = {
      config: testConfig,
      logger: pino({ level: 'silent' }),
      lifecycle: {} as never,
      startupDurationMs: 0,
    };

    const handler = new CommandHandler(ctx as never, {});
    const router = new CommandRouter();
    const intent = router.route('абракадабра');
    const result = await handler.handle(intent);
    expect(result.text).toContain('Не понял');
  });
});
