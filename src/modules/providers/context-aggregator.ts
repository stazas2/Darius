import type { Task } from '../../core/domain/task.js';
import type { Meeting } from '../../core/domain/meeting.js';
import type { WeatherSnapshot } from '../../core/domain/weather.js';
import type { DailyContext } from '../../core/domain/daily-context.js';
import type { ContextProvider } from '../../core/contracts/provider.js';
import { createChildLogger } from '../../infrastructure/logging/index.js';

interface AggregatorProviders {
  tasks?: ContextProvider<Task[]>;
  meetings?: ContextProvider<Meeting[]>;
  weather?: ContextProvider<WeatherSnapshot>;
}

export class ContextAggregator {
  private log = createChildLogger('aggregator');

  constructor(private providers: AggregatorProviders) {}

  async aggregate(): Promise<DailyContext> {
    const warnings: string[] = [];
    const startTime = Date.now();

    const [tasks, meetings, weather] = await Promise.all([
      this.safeFetch('tasks', this.providers.tasks, [] as Task[]),
      this.safeFetch('meetings', this.providers.meetings, [] as Meeting[]),
      this.safeFetch('weather', this.providers.weather, null),
    ]);

    if (tasks.warnings.length) warnings.push(...tasks.warnings);
    if (meetings.warnings.length) warnings.push(...meetings.warnings);
    if (weather.warnings.length) warnings.push(...weather.warnings);

    const duration = Date.now() - startTime;
    this.log.info({ duration, warnings: warnings.length }, 'Context aggregated');

    return {
      generatedAt: new Date(),
      tasks: tasks.data,
      meetings: meetings.data,
      weather: weather.data,
      yesterdaySummary: null,
      warnings,
    };
  }

  private async safeFetch<T>(
    name: string,
    provider: ContextProvider<T> | undefined,
    fallback: T,
  ): Promise<{ data: T; warnings: string[] }> {
    if (!provider || !provider.isEnabled()) {
      return { data: fallback, warnings: [] };
    }

    try {
      const result = await provider.fetch();
      return { data: result.data, warnings: result.warnings };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.warn({ provider: name, err: message }, 'Provider failed, using fallback');
      return { data: fallback, warnings: [`${name}: ${message}`] };
    }
  }
}
