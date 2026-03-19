import { describe, it, expect } from 'vitest';
import { CommandRouter } from '../modules/commands/router.js';
import { normalizeCommand } from '../modules/commands/normalizer.js';

describe('normalizeCommand', () => {
  it('strips wake word', () => {
    expect(normalizeCommand('Дариус, что у меня сегодня?')).toBe('что у меня сегодня');
    expect(normalizeCommand('darius what is today')).toBe('what is today');
  });

  it('strips filler prefixes', () => {
    expect(normalizeCommand('пожалуйста открой notion')).toBe('открой notion');
    expect(normalizeCommand('можешь показать погоду')).toBe('показать погоду');
  });

  it('strips trailing punctuation', () => {
    expect(normalizeCommand('какая погода?')).toBe('какая погода');
    expect(normalizeCommand('стоп!')).toBe('стоп');
  });

  it('lowercases', () => {
    expect(normalizeCommand('СТОП')).toBe('стоп');
  });

  it('handles combined wake word + filler', () => {
    expect(normalizeCommand('Дариус, пожалуйста открой notion')).toBe('открой notion');
  });
});

describe('CommandRouter', () => {
  const router = new CommandRouter();

  it('routes today overview', () => {
    expect(router.route('что у меня сегодня?').type).toBe('get_today_overview');
    expect(router.route('Дариус, что у меня на сегодня?').type).toBe('get_today_overview');
    expect(router.route('план на сегодня').type).toBe('get_today_overview');
  });

  it('routes meetings', () => {
    expect(router.route('какие встречи?').type).toBe('get_meetings');
    expect(router.route('Дариус, какие сегодня встречи?').type).toBe('get_meetings');
    expect(router.route('есть ли созвоны').type).toBe('get_meetings');
  });

  it('routes tasks', () => {
    expect(router.route('какие задачи на сегодня?').type).toBe('get_tasks');
    expect(router.route('что делать').type).toBe('get_tasks');
  });

  it('routes weather', () => {
    expect(router.route('какая погода?').type).toBe('get_weather');
    expect(router.route('что на улице').type).toBe('get_weather');
  });

  it('routes repeat briefing', () => {
    expect(router.route('повтори отчёт').type).toBe('repeat_briefing');
    expect(router.route('повтори брифинг').type).toBe('repeat_briefing');
  });

  it('routes profile with entity extraction', () => {
    const intent = router.route('включи режим work');
    expect(intent.type).toBe('run_profile');
    expect(intent.entities['profileId']).toBe('work');
  });

  it('routes open app with entity extraction', () => {
    const intent = router.route('открой Notion');
    expect(intent.type).toBe('open_app');
    expect(intent.entities['target']).toBe('notion');
  });

  it('routes stop commands', () => {
    expect(router.route('стоп').type).toBe('stop');
    expect(router.route('замолчи').type).toBe('stop');
  });

  it('routes help', () => {
    expect(router.route('помощь').type).toBe('help');
    expect(router.route('что ты умеешь?').type).toBe('help');
  });

  it('returns unknown for unrecognized commands', () => {
    const intent = router.route('абракадабра фокус покус');
    expect(intent.type).toBe('unknown');
    expect(intent.confidence).toBe(0);
  });

  it('preserves rawText', () => {
    const raw = 'Дариус, какая погода?';
    expect(router.route(raw).rawText).toBe(raw);
  });
});
