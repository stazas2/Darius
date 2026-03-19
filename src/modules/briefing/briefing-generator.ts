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
      todoCount: todoTasks.length,
      urgentCount: urgentTasks.length,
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
    todoCount: number;
    urgentCount: number;
    meetingCount: number;
    nextMeetingText: string | null;
    weatherText: string | null;
  }): string {
    const parts: string[] = [];

    parts.push(`${params.greeting}. ${params.timeText}.`);

    if (params.todoCount > 0) {
      parts.push(`У вас ${this.pluralizeTasks(params.todoCount)} на сегодня.`);
      if (params.urgentCount > 0) {
        parts.push(`Из них ${this.pluralizeTasks(params.urgentCount, 'срочных')}.`);
      }
    } else {
      parts.push('На сегодня задач нет.');
    }

    if (params.meetingCount > 0) {
      parts.push(`${this.pluralizeMeetings(params.meetingCount)}.`);
      if (params.nextMeetingText) {
        parts.push(`Ближайшая: ${params.nextMeetingText}.`);
      }
    } else {
      parts.push('Встреч нет.');
    }

    if (params.weatherText) {
      parts.push(`На улице ${params.weatherText}.`);
    }

    return parts.join(' ');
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
