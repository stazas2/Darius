import type { ContextProvider, ProviderResult } from '../../../core/contracts/provider.js';
import type { WeatherSnapshot } from '../../../core/domain/weather.js';
import { ProviderError } from '../../../core/errors/index.js';
import { getCached, setCache } from '../../../infrastructure/cache/index.js';
import { createChildLogger } from '../../../infrastructure/logging/index.js';
import { withRetry } from '../../../infrastructure/retry.js';

interface WttrCurrentCondition {
  temp_C: string;
  weatherDesc: Array<{ value: string }>;
  lang_ru?: Array<{ value: string }>;
  windspeedKmph: string;
}

interface WttrResponse {
  current_condition?: WttrCurrentCondition[];
  data?: {
    current_condition?: WttrCurrentCondition[];
  };
}

const CACHE_KEY = 'weather';

export interface WeatherProviderConfig {
  enabled: boolean;
  city: string;
  timeoutMs: number;
  cacheTtlMs: number;
}

export class WeatherProvider implements ContextProvider<WeatherSnapshot> {
  readonly id = 'weather';
  readonly name = 'Weather (wttr.in)';
  private log = createChildLogger('weather-provider');

  constructor(private config: WeatherProviderConfig) {}

  isEnabled(): boolean {
    return this.config.enabled;
  }

  async fetch(): Promise<ProviderResult<WeatherSnapshot>> {
    // Stale grace: 10 minutes after TTL expires, still return stale data
    const cached = await getCached<WeatherSnapshot>(CACHE_KEY, 600_000);
    if (cached && !cached.isStale) {
      this.log.debug('Returning cached weather');
      return { data: cached.data, fromCache: true, fetchedAt: new Date(cached.data.fetchedAt), warnings: [] };
    }

    try {
      const fresh = await withRetry(() => this.fetchFromApi(), 'weather', { maxAttempts: 2 });
      return fresh;
    } catch (err) {
      // If we have stale data, return it with a warning instead of failing
      if (cached) {
        this.log.warn('Returning stale weather data');
        return {
          data: cached.data,
          fromCache: true,
          fetchedAt: new Date(cached.data.fetchedAt),
          warnings: ['weather: using stale data'],
        };
      }
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('weather', 'Failed to fetch weather', err);
    }
  }

  private async fetchFromApi(): Promise<ProviderResult<WeatherSnapshot>> {
      const url = `https://wttr.in/${encodeURIComponent(this.config.city)}?format=j1&lang=ru`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);

      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Darius/0.1.0' },
      });
      clearTimeout(timeout);

      if (!res.ok) {
        throw new ProviderError('weather', `wttr.in returned ${res.status}`);
      }

      const json = (await res.json()) as WttrResponse;
      const conditions = json.current_condition ?? json.data?.current_condition;
      if (!conditions?.length) {
        throw new ProviderError('weather', 'No current conditions in response');
      }
      const current = conditions[0];

      const condition = current.lang_ru?.[0]?.value
        ?? current.weatherDesc?.[0]?.value
        ?? 'Unknown';

      const snapshot: WeatherSnapshot = {
        temperatureC: parseInt(current.temp_C, 10),
        condition,
        windKph: parseInt(current.windspeedKmph, 10),
        fetchedAt: new Date(),
        source: 'wttr.in',
      };

      await setCache(CACHE_KEY, snapshot, this.config.cacheTtlMs);
      this.log.info({ city: this.config.city, temp: snapshot.temperatureC }, 'Weather fetched');

      return { data: snapshot, fromCache: false, fetchedAt: snapshot.fetchedAt, warnings: [] };
  }
}
