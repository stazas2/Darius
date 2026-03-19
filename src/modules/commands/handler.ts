import type { Intent } from './intent.js';
import type { AppContext } from '../../app/bootstrap.js';
import { SystemProvider } from '../providers/system/index.js';
import { ContextAggregator } from '../providers/context-aggregator.js';
import { BriefingGenerator, formatBriefingForConsole } from '../briefing/index.js';
import type { DailyContext } from '../../core/domain/daily-context.js';
import type { DailyBriefing } from '../../core/domain/briefing.js';

export interface CommandResult {
  text: string;
  speechText?: string;
}

type ProviderFactories = {
  tasks?: () => import('../../core/contracts/provider.js').ContextProvider<import('../../core/domain/task.js').Task[]> | undefined;
  meetings?: () => import('../../core/contracts/provider.js').ContextProvider<import('../../core/domain/meeting.js').Meeting[]> | undefined;
  weather?: () => import('../../core/contracts/provider.js').ContextProvider<import('../../core/domain/weather.js').WeatherSnapshot> | undefined;
};

export class CommandHandler {
  private cachedContext: DailyContext | null = null;
  private cachedBriefing: DailyBriefing | null = null;

  constructor(
    private ctx: AppContext,
    private providerFactories: ProviderFactories,
  ) {}

  async handle(intent: Intent): Promise<CommandResult> {
    switch (intent.type) {
      case 'get_today_overview':
      case 'repeat_briefing':
        return this.handleBriefing();
      case 'get_tasks':
        return this.handleTasks();
      case 'get_meetings':
        return this.handleMeetings();
      case 'get_weather':
        return this.handleWeather();
      case 'help':
        return this.handleHelp();
      case 'stop':
        return { text: 'Хорошо, молчу.' };
      case 'run_profile':
        return { text: `Профили пока не реализованы. Запрошен: ${intent.entities['profileId'] ?? 'unknown'}` };
      case 'open_app':
        return { text: `Открытие приложений пока не реализовано. Запрошено: ${intent.entities['target'] ?? 'unknown'}` };
      case 'open_url':
        return { text: 'Открытие URL пока не реализовано.' };
      case 'unknown':
        return { text: `Не понял команду: "${intent.rawText}". Скажите "помощь" для списка команд.` };
    }
  }

  private async getBriefing(): Promise<{ context: DailyContext; briefing: DailyBriefing }> {
    if (this.cachedContext && this.cachedBriefing) {
      return { context: this.cachedContext, briefing: this.cachedBriefing };
    }

    const systemProvider = new SystemProvider();
    const system = (await systemProvider.fetch()).data;

    const aggregator = new ContextAggregator({
      tasks: this.providerFactories.tasks?.(),
      meetings: this.providerFactories.meetings?.(),
      weather: this.providerFactories.weather?.(),
    });

    const context = await aggregator.aggregate();
    const briefing = new BriefingGenerator().generate(context, system);

    this.cachedContext = context;
    this.cachedBriefing = briefing;

    return { context, briefing };
  }

  private async handleBriefing(): Promise<CommandResult> {
    const { briefing } = await this.getBriefing();
    return {
      text: formatBriefingForConsole(briefing),
      speechText: briefing.speechText,
    };
  }

  private async handleTasks(): Promise<CommandResult> {
    const { briefing } = await this.getBriefing();
    const { tasksSummary } = briefing;

    if (tasksSummary.total === 0) {
      return { text: 'На сегодня задач нет.', speechText: 'На сегодня задач нет.' };
    }

    const lines = [`Задач на сегодня: ${tasksSummary.total}`];
    if (tasksSummary.urgent > 0) lines.push(`Срочных: ${tasksSummary.urgent}`);
    if (tasksSummary.topTasks.length > 0) {
      lines.push('');
      for (const t of tasksSummary.topTasks) {
        lines.push(`  • ${t}`);
      }
    }
    const text = lines.join('\n');
    return { text, speechText: `У вас ${tasksSummary.total} задач на сегодня.` };
  }

  private async handleMeetings(): Promise<CommandResult> {
    const { briefing } = await this.getBriefing();
    const { meetingsSummary } = briefing;

    if (meetingsSummary.total === 0) {
      return { text: 'Сегодня встреч нет.', speechText: 'Сегодня встреч нет.' };
    }

    let text = `Встреч сегодня: ${meetingsSummary.total}`;
    if (meetingsSummary.nextMeeting) {
      text += `\nБлижайшая: ${meetingsSummary.nextMeeting}`;
    }
    return { text, speechText: text };
  }

  private async handleWeather(): Promise<CommandResult> {
    const { briefing } = await this.getBriefing();

    if (!briefing.weatherText) {
      return { text: 'Погода недоступна.', speechText: 'Данные о погоде сейчас недоступны.' };
    }

    const text = `Погода: ${briefing.weatherText}`;
    return { text, speechText: `На улице ${briefing.weatherText}.` };
  }

  private handleHelp(): CommandResult {
    const lines = [
      'Доступные команды:',
      '  • что у меня сегодня? — обзор дня',
      '  • какие встречи? — встречи на сегодня',
      '  • какие задачи? — задачи на сегодня',
      '  • какая погода? — текущая погода',
      '  • повтори отчёт — повторить брифинг',
      '  • стоп — остановить',
      '  • помощь — этот список',
    ];
    return { text: lines.join('\n') };
  }
}
