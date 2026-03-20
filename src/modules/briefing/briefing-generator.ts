import type { DailyContext } from '../../core/domain/daily-context.js';
import type { DailyBriefing, QuickAction } from '../../core/domain/briefing.js';
import type { Task } from '../../core/domain/task.js';
import type { SystemInfo } from '../providers/system/index.js';

function formatTime(date: Date): string {
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function getGreeting(hour: number): string {
  if (hour < 6) return 'Доброй ночи';
  if (hour < 12) return 'Доброе утро';
  if (hour < 18) return 'Добрый день';
  return 'Добрый вечер';
}

export class BriefingGenerator {
  generate(context: DailyContext, system: SystemInfo): DailyBriefing {
    const hour = system.currentTime.getHours();
    const greeting = getGreeting(hour);
    const timeText = `Сейчас ${formatTime(system.currentTime)}, ${system.dayOfWeekRu}`;

    const urgentTasks = context.tasks.filter((t) => t.priority === 'urgent' || t.priority === 'high');
    const todoTasks = context.tasks.filter((t) => t.status !== 'done');
    const topTasks = todoTasks.slice(0, 3).map((t) => t.title);

    const nextMeeting = context.meetings[0];
    const nextMeetingText = nextMeeting
      ? `${nextMeeting.title} в ${formatTime(nextMeeting.startAt)}`
      : null;

    const weatherText = context.weather
      ? `${context.weather.temperatureC}°C, ${context.weather.condition.toLowerCase()}`
      : null;

    const quickActions = this.buildQuickActions(context);

    const speechText = this.buildSpeechText({
      greeting,
      timeText,
      tasks: todoTasks,
      meetingCount: context.meetings.length,
      nextMeetingText,
      weatherText,
    });

    return {
      title: 'Дневной брифинг',
      greeting,
      timeText,
      weatherText,
      tasksSummary: {
        total: todoTasks.length,
        urgent: urgentTasks.length,
        topTasks,
        notStarted: todoTasks.filter((t) => t.status === 'todo').map((t) => t.title),
        inProgress: todoTasks.filter((t) => t.status === 'in_progress').map((t) => t.title),
      },
      meetingsSummary: {
        total: context.meetings.length,
        nextMeeting: nextMeetingText,
      },
      yesterdaySummary: context.yesterdaySummary,
      quickActions,
      speechText,
      warnings: context.warnings,
    };
  }

  private buildQuickActions(context: DailyContext): QuickAction[] {
    const actions: QuickAction[] = [];

    const firstTask = context.tasks.find((t) => t.status !== 'done');
    if (firstTask?.url) {
      actions.push({ id: 'open_first_task', label: `Открыть: ${firstTask.title}`, command: `open_url ${firstTask.url}` });
    }

    if (context.meetings[0]?.url) {
      actions.push({ id: 'open_next_meeting', label: `Присоединиться: ${context.meetings[0].title}`, command: `open_url ${context.meetings[0].url}` });
    }

    return actions;
  }

  private buildSpeechText(params: {
    greeting: string;
    timeText: string;
    tasks: Task[];
    meetingCount: number;
    nextMeetingText: string | null;
    weatherText: string | null;
  }): string {
    const parts: string[] = [];

    parts.push(`${params.greeting}. ${params.timeText}.`);

    // Group tasks by status
    const notStarted = params.tasks.filter((t) => t.status === 'todo');
    const inProgress = params.tasks.filter((t) => t.status === 'in_progress');

    if (notStarted.length === 0 && inProgress.length === 0) {
      parts.push('На сегодня задач нет.');
    } else {
      if (notStarted.length > 0) {
        parts.push(`${this.pluralizeTasks(notStarted.length)} ещё не ${notStarted.length === 1 ? 'начата' : 'начаты'}:`);
        notStarted.forEach((t, i) => {
          parts.push(`${this.ordinal(i + 1)} — ${t.title}.`);
        });
      }

      if (inProgress.length > 0) {
        parts.push(`${this.pluralizeTasks(inProgress.length)} в процессе:`);
        inProgress.forEach((t, i) => {
          parts.push(`${this.ordinal(i + 1)} — ${t.title}.`);
        });
      }
    }

    if (params.meetingCount > 0) {
      parts.push(`${this.pluralizeMeetings(params.meetingCount)}.`);
      if (params.nextMeetingText) {
        parts.push(`Ближайшая: ${params.nextMeetingText}.`);
      }
    }

    if (params.weatherText) {
      parts.push(`На улице ${params.weatherText}.`);
    }

    return parts.join(' ');
  }

  private ordinal(n: number): string {
    const words = ['', 'первая', 'вторая', 'третья', 'четвёртая', 'пятая', 'шестая', 'седьмая', 'восьмая', 'девятая', 'десятая'];
    return words[n] ?? `${n}-я`;
  }

  private pluralizeTasks(count: number, adjective?: string): string {
    const adj = adjective ? ` ${adjective}` : '';
    if (count === 1) return `${count}${adj} задача`;
    if (count >= 2 && count <= 4) return `${count}${adj} задачи`;
    return `${count}${adj} задач`;
  }

  private pluralizeMeetings(count: number): string {
    if (count === 1) return `${count} встреча`;
    if (count >= 2 && count <= 4) return `${count} встречи`;
    return `${count} встреч`;
  }
}
