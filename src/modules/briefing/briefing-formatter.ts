import type { DailyBriefing } from '../../core/domain/briefing.js';

export function formatBriefingForConsole(briefing: DailyBriefing): string {
  const lines: string[] = [];

  lines.push(`  ${briefing.greeting}!`);
  lines.push(`  ${briefing.timeText}`);
  lines.push('');

  if (briefing.weatherText) {
    lines.push(`  Погода: ${briefing.weatherText}`);
  }

  if (briefing.tasksSummary.notStarted.length > 0) {
    lines.push(`  Не начаты (${briefing.tasksSummary.notStarted.length}):`);
    for (const task of briefing.tasksSummary.notStarted) {
      lines.push(`    • ${task}`);
    }
  }
  if (briefing.tasksSummary.inProgress.length > 0) {
    lines.push(`  В процессе (${briefing.tasksSummary.inProgress.length}):`);
    for (const task of briefing.tasksSummary.inProgress) {
      lines.push(`    • ${task}`);
    }
  }
  if (briefing.tasksSummary.total === 0) {
    lines.push('  Задач нет');
  }

  lines.push(`  Встречи: ${briefing.meetingsSummary.total}`);
  if (briefing.meetingsSummary.nextMeeting) {
    lines.push(`    Ближайшая: ${briefing.meetingsSummary.nextMeeting}`);
  }

  if (briefing.yesterdaySummary) {
    lines.push('');
    lines.push(`  Вчера: ${briefing.yesterdaySummary}`);
  }

  if (briefing.quickActions.length > 0) {
    lines.push('');
    lines.push('  Быстрые действия:');
    for (const action of briefing.quickActions) {
      lines.push(`    → ${action.label}`);
    }
  }

  if (briefing.warnings.length > 0) {
    lines.push('');
    lines.push('  ⚠ Предупреждения:');
    for (const w of briefing.warnings) {
      lines.push(`    - ${w}`);
    }
  }

  const border = '─'.repeat(50);
  return `\n┌${border}┐\n│ ${'Дневной брифинг'.padEnd(49)}│\n├${border}┤\n${lines.map((l) => `│${l.padEnd(50)}│`).join('\n')}\n└${border}┘`;
}
