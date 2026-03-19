import { z } from 'zod/v4';

export const providerConfigSchema = z.object({
  enabled: z.boolean().default(true),
  timeoutMs: z.number().int().positive().default(10_000),
  cacheTtlMs: z.number().int().nonnegative().default(300_000),
});

export const notionFieldMappingSchema = z.object({
  title: z.string().optional(),
  status: z.string().optional(),
  priority: z.string().optional(),
  due: z.string().optional(),
  tags: z.string().optional(),
});

export const notionConfigSchema = providerConfigSchema.extend({
  databaseId: z.string().min(1),
  fieldMapping: notionFieldMappingSchema.optional(),
});

export const calendarConfigSchema = providerConfigSchema.extend({
  icsUrl: z.string().url(),
});

export const weatherConfigSchema = providerConfigSchema.extend({
  apiKey: z.string().min(1).optional(),
  city: z.string().min(1).default('Moscow'),
});

export const voiceConfigSchema = z.object({
  mode: z.enum(['hold', 'continuous']).default('hold'),
});

export const loggingConfigSchema = z.object({
  level: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  pretty: z.boolean().default(true),
});

export const providersSchema = z.object({
  notion: notionConfigSchema.optional(),
  calendar: calendarConfigSchema.optional(),
  weather: weatherConfigSchema.optional(),
});

export const appConfigSchema = z.object({
  language: z.enum(['ru', 'en']).default('ru'),
  dataDir: z.string().default('./data'),
  logging: loggingConfigSchema
    .or(z.undefined())
    .transform((v) => loggingConfigSchema.parse(v ?? {})),
  providers: providersSchema
    .or(z.undefined())
    .transform((v) => providersSchema.parse(v ?? {})),
  voice: voiceConfigSchema
    .or(z.undefined())
    .transform((v) => voiceConfigSchema.parse(v ?? {})),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
export type NotionConfig = z.infer<typeof notionConfigSchema>;
export type CalendarConfig = z.infer<typeof calendarConfigSchema>;
export type WeatherConfig = z.infer<typeof weatherConfigSchema>;
export type VoiceConfig = z.infer<typeof voiceConfigSchema>;
