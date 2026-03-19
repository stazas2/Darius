export interface WeatherSnapshot {
  temperatureC: number;
  condition: string;
  windKph?: number;
  fetchedAt: Date;
  source: string;
}
