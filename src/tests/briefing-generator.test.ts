import { describe, it, expect } from 'vitest';
import { BriefingGenerator } from '../modules/briefing/briefing-generator.js';
import type { DailyContext } from '../core/domain/daily-context.js';
import type { SystemInfo } from '../modules/providers/system/system-provider.js';

function makeSystem(overrides?: Partial<SystemInfo>): SystemInfo {
  return {
    currentTime: new Date('2026-03-19T08:30:00'),
    dayOfWeek: 'Thursday',
    dayOfWeekRu: 'четверг',
    hostname: 'test-pc',
    username: 'testuser',
    isOnline: true,
    ...overrides,
  };
}

function makeContext(overrides?: Partial<DailyContext>): DailyContext {
  return {
    generatedAt: new Date(),
    tasks: [],
    meetings: [],
    weather: null,
    yesterdaySummary: null,
    warnings: [],
    ...overrides,
  };
}

describe('BriefingGenerator', () => {
  const gen = new BriefingGenerator();

  it('generates empty briefing', () => {
    const briefing = gen.generate(makeContext(), makeSystem());
    expect(briefing.greeting).toBe('Доброе утро');
    expect(briefing.timeText).toContain('четверг');
    expect(briefing.tasksSummary.total).toBe(0);
    expect(briefing.meetingsSummary.total).toBe(0);
    expect(briefing.weatherText).toBeNull();
    expect(briefing.speechText).toContain('задач нет');
  });

  it('includes weather when available', () => {
    const ctx = makeContext({
      weather: { temperatureC: 12, condition: 'Ясно', fetchedAt: new Date(), source: 'test' },
    });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.weatherText).toBe('12°C, ясно');
    expect(briefing.speechText).toContain('12°C');
  });

  it('counts tasks and picks top 3', () => {
    const ctx = makeContext({
      tasks: [
        { id: '1', source: 'notion', title: 'Task A', status: 'todo', tags: [], priority: 'urgent' },
        { id: '2', source: 'notion', title: 'Task B', status: 'in_progress', tags: [] },
        { id: '3', source: 'notion', title: 'Task C', status: 'todo', tags: [] },
        { id: '4', source: 'notion', title: 'Task D', status: 'todo', tags: [] },
        { id: '5', source: 'notion', title: 'Task E', status: 'done', tags: [] },
      ],
    });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.tasksSummary.total).toBe(4); // excludes done
    expect(briefing.tasksSummary.urgent).toBe(1);
    expect(briefing.tasksSummary.topTasks).toHaveLength(3);
    expect(briefing.tasksSummary.notStarted).toHaveLength(3);
    expect(briefing.tasksSummary.inProgress).toHaveLength(1);
    expect(briefing.speechText).toContain('не начат');
  });

  it('handles 1 task correctly (singular)', () => {
    const ctx = makeContext({
      tasks: [{ id: '1', source: 'notion', title: 'Solo task', status: 'todo', tags: [] }],
    });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.speechText).toContain('не начата');
  });

  it('includes meetings info', () => {
    const ctx = makeContext({
      meetings: [
        { id: 'm1', title: 'Standup', startAt: new Date('2026-03-19T10:00:00'), endAt: new Date('2026-03-19T10:30:00'), source: 'ics' },
        { id: 'm2', title: 'Review', startAt: new Date('2026-03-19T14:00:00'), endAt: new Date('2026-03-19T15:00:00'), source: 'ics' },
      ],
    });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.meetingsSummary.total).toBe(2);
    expect(briefing.meetingsSummary.nextMeeting).toContain('Standup');
    expect(briefing.speechText).toContain('2 встречи');
  });

  it('greets based on time of day', () => {
    expect(gen.generate(makeContext(), makeSystem({ currentTime: new Date('2026-03-19T03:00:00') })).greeting).toBe('Доброй ночи');
    expect(gen.generate(makeContext(), makeSystem({ currentTime: new Date('2026-03-19T08:00:00') })).greeting).toBe('Доброе утро');
    expect(gen.generate(makeContext(), makeSystem({ currentTime: new Date('2026-03-19T14:00:00') })).greeting).toBe('Добрый день');
    expect(gen.generate(makeContext(), makeSystem({ currentTime: new Date('2026-03-19T20:00:00') })).greeting).toBe('Добрый вечер');
  });

  it('includes warnings in output', () => {
    const ctx = makeContext({ warnings: ['weather: timeout'] });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.warnings).toContain('weather: timeout');
  });

  it('creates quick action for first task with URL', () => {
    const ctx = makeContext({
      tasks: [{ id: '1', source: 'notion', title: 'My Task', status: 'todo', tags: [], url: 'https://notion.so/task1' }],
    });
    const briefing = gen.generate(ctx, makeSystem());
    expect(briefing.quickActions).toHaveLength(1);
    expect(briefing.quickActions[0].label).toContain('My Task');
  });
});
