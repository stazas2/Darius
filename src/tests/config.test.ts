import { describe, it, expect } from 'vitest';
import { appConfigSchema } from '../infrastructure/config/schema.js';

describe('appConfigSchema', () => {
  it('parses empty object with defaults', () => {
    const result = appConfigSchema.parse({});
    expect(result.language).toBe('ru');
    expect(result.dataDir).toBe('./data');
    expect(result.logging.level).toBe('info');
    expect(result.logging.pretty).toBe(true);
    expect(result.providers).toEqual({});
  });

  it('parses full config', () => {
    const result = appConfigSchema.parse({
      language: 'en',
      dataDir: './custom-data',
      logging: { level: 'debug', pretty: false },
      providers: {
        notion: { databaseId: 'abc123' },
        weather: { city: 'London' },
      },
    });
    expect(result.language).toBe('en');
    expect(result.logging.level).toBe('debug');
    expect(result.providers.notion?.databaseId).toBe('abc123');
    expect(result.providers.weather?.city).toBe('London');
  });

  it('rejects invalid log level', () => {
    expect(() => appConfigSchema.parse({ logging: { level: 'verbose' } })).toThrow();
  });

  it('rejects notion without databaseId', () => {
    expect(() => appConfigSchema.parse({ providers: { notion: {} } })).toThrow();
  });
});
