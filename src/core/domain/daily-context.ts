import type { Task } from './task.js';
import type { Meeting } from './meeting.js';
import type { WeatherSnapshot } from './weather.js';

export interface DailyContext {
  generatedAt: Date;
  tasks: Task[];
  meetings: Meeting[];
  weather: WeatherSnapshot | null;
  yesterdaySummary: string | null;
  warnings: string[];
}
