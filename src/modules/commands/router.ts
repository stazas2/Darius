import type { Intent, IntentType } from './intent.js';
import { normalizeCommand } from './normalizer.js';

interface RouteRule {
  type: IntentType;
  patterns: RegExp[];
  extractEntities?: (text: string, match: RegExpMatchArray) => Record<string, string>;
}

const RULES: RouteRule[] = [
  {
    type: 'get_today_overview',
    patterns: [
      /что .*сегодня/,
      /план.* на сегодня/,
      /обзор дня/,
      /что на сегодня/,
      /сегодняшн/,
    ],
  },
  {
    type: 'get_meetings',
    patterns: [
      /встреч/,
      /собрани/,
      /митинг/,
      /созвон/,
      /календар/,
    ],
  },
  {
    type: 'get_tasks',
    patterns: [
      /задач/,
      /таск/,
      /дел[аоы\s]/,
      /что делать/,
      /что нужно/,
    ],
  },
  {
    type: 'get_weather',
    patterns: [
      /погод/,
      /температур/,
      /на улице/,
      /weather/,
    ],
  },
  {
    type: 'repeat_briefing',
    patterns: [
      /повтори.*(?:отчёт|отчет|брифинг|briefing)/,
      /ещ[ёе] раз.*(?:отчёт|отчет|брифинг)/,
      /(?:отчёт|отчет|брифинг).*повтори/,
    ],
  },
  {
    type: 'run_profile',
    patterns: [
      /включи.*(?:режим|профиль)\s+(\S+)/,
      /(?:режим|профиль)\s+(\S+)/,
      /запусти.*(?:режим|профиль)\s+(\S+)/,
    ],
    extractEntities: (_text, match) => ({ profileId: match[1] ?? '' }),
  },
  {
    type: 'open_app',
    patterns: [
      /открой\s+(.+)/,
      /запусти\s+(.+)/,
      /open\s+(.+)/,
    ],
    extractEntities: (_text, match) => ({ target: match[1]?.trim() ?? '' }),
  },
  {
    type: 'stop',
    patterns: [
      /^стоп$/,
      /замолчи/,
      /выключи.*голос/,
      /хватит/,
      /тихо/,
    ],
  },
  {
    type: 'help',
    patterns: [
      /помо[гщ]/,
      /что .*умеешь/,
      /команд/,
      /help/,
    ],
  },
];

export class CommandRouter {
  route(rawText: string): Intent {
    const normalized = normalizeCommand(rawText);

    for (const rule of RULES) {
      for (const pattern of rule.patterns) {
        const match = normalized.match(pattern);
        if (match) {
          const entities = rule.extractEntities
            ? rule.extractEntities(normalized, match)
            : {};

          return {
            type: rule.type,
            confidence: 1.0,
            entities,
            rawText,
          };
        }
      }
    }

    return {
      type: 'unknown',
      confidence: 0,
      entities: {},
      rawText,
    };
  }
}
