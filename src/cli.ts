import { Command } from 'commander';
import { bootstrap } from './app/index.js';
import { SystemProvider } from './modules/providers/system/index.js';
import { WeatherProvider } from './modules/providers/weather/index.js';
import { NotionProvider } from './modules/providers/notion/index.js';
import { CalendarProvider } from './modules/providers/calendar/index.js';
import { ContextAggregator } from './modules/providers/context-aggregator.js';
import { BriefingGenerator, formatBriefingForConsole } from './modules/briefing/index.js';

const program = new Command();

program
  .name('darius')
  .description('Local-first desktop orchestration assistant')
  .version('0.1.0');

program
  .command('briefing')
  .description('Generate and display the daily briefing')
  .action(async () => {
    const ctx = await bootstrap();

    try {
      const systemProvider = new SystemProvider();
      const systemResult = await systemProvider.fetch();
      const system = systemResult.data;

      const aggregator = new ContextAggregator({
        tasks: createNotionProvider(ctx.config),
        meetings: createCalendarProvider(ctx.config),
        weather: createWeatherProvider(ctx.config),
      });

      const context = await aggregator.aggregate();
      const generator = new BriefingGenerator();
      const briefing = generator.generate(context, system);

      console.log(formatBriefingForConsole(briefing));
    } catch (err) {
      ctx.logger.error({ err }, 'Briefing generation failed');
    }

    await ctx.lifecycle.shutdown();
  });

program
  .command('status')
  .description('Show application status')
  .action(async () => {
    const ctx = await bootstrap();
    console.log(`State: ${ctx.lifecycle.getState()}`);
    console.log(`Language: ${ctx.config.language}`);
    console.log(`Data dir: ${ctx.config.dataDir}`);
    console.log(`Log level: ${ctx.config.logging.level}`);
    const providers = Object.entries(ctx.config.providers)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);
    console.log(`Providers: ${providers.length > 0 ? providers.join(', ') : 'none configured'}`);
    await ctx.lifecycle.shutdown();
  });

program.parse();

// Factory helpers — create providers only if configured

function createNotionProvider(config: { providers: Record<string, unknown> }) {
  const nc = config.providers['notion'] as { enabled: boolean; databaseId: string; timeoutMs: number; cacheTtlMs: number } | undefined;
  if (!nc || !process.env['NOTION_API_KEY']) return undefined;
  try {
    return new NotionProvider(nc);
  } catch {
    return undefined;
  }
}

function createCalendarProvider(config: { providers: Record<string, unknown> }) {
  const cc = config.providers['calendar'] as { enabled: boolean; icsUrl: string; timeoutMs: number; cacheTtlMs: number } | undefined;
  if (!cc) return undefined;
  return new CalendarProvider(cc);
}

function createWeatherProvider(config: { providers: Record<string, unknown> }) {
  const wc = config.providers['weather'] as { enabled: boolean; city: string; timeoutMs: number; cacheTtlMs: number } | undefined;
  if (!wc) return undefined;
  return new WeatherProvider(wc);
}
