import { Command } from 'commander';
import { bootstrap, type AppContext } from './app/index.js';
import { WeatherProvider } from './modules/providers/weather/index.js';
import { NotionProvider } from './modules/providers/notion/index.js';
import { CalendarProvider } from './modules/providers/calendar/index.js';
import { CommandRouter } from './modules/commands/index.js';
import { CommandHandler } from './modules/commands/handler.js';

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
      const handler = createHandler(ctx);
      const router = new CommandRouter();
      const intent = router.route('что у меня сегодня');
      const result = await handler.handle(intent);
      console.log(result.text);
    } catch (err) {
      ctx.logger.error({ err }, 'Briefing generation failed');
    }
    await ctx.lifecycle.shutdown();
  });

program
  .command('ask <text>')
  .description('Ask Darius a question or give a command')
  .action(async (text: string) => {
    const ctx = await bootstrap();
    try {
      const router = new CommandRouter();
      const intent = router.route(text);
      ctx.logger.info({ intent: intent.type, confidence: intent.confidence, entities: intent.entities }, 'Intent resolved');

      const handler = createHandler(ctx);
      const result = await handler.handle(intent);
      console.log(result.text);
    } catch (err) {
      ctx.logger.error({ err }, 'Command execution failed');
    }
    await ctx.lifecycle.shutdown();
  });

program
  .command('serve')
  .description('Start web UI server with system tray')
  .option('-p, --port <number>', 'Port number', '3120')
  .option('--no-tray', 'Disable system tray icon')
  .option('--no-voice', 'Disable voice (hotkey + STT/TTS)')
  .action(async (opts: { port: string; tray: boolean; voice: boolean }) => {
    const ctx = await bootstrap(undefined, { singleInstance: true });
    const handler = createHandler(ctx);
    const port = parseInt(opts.port, 10);

    const { createWebServer } = await import('./interfaces/web/index.js');
    await createWebServer(ctx, handler, { port, host: '127.0.0.1' });

    if (opts.tray) {
      const { createTray } = await import('./interfaces/tray/index.js');
      await createTray(ctx, port);
    }

    if (opts.voice && process.env['ELEVENLABS_API_KEY']) {
      try {
        const { ElevenLabsSTT, ElevenLabsTTS, EdgeTTS, FallbackTTS, VoiceSessionManager, HotkeyManager } =
          await import('./modules/voice/index.js');

        const voiceMode = ctx.config.voice?.mode ?? 'hold';
        const stt = new ElevenLabsSTT();
        const tts = new FallbackTTS(new ElevenLabsTTS(), new EdgeTTS());
        const voiceSession = new VoiceSessionManager(stt, tts, handler, voiceMode);

        const hotkey = new HotkeyManager();
        hotkey.register((event) => {
          if (event === 'press') voiceSession.onHotkeyPress();
          else if (event === 'release') voiceSession.onHotkeyRelease();
        });

        const { broadcastVoiceState } = await import('./interfaces/web/index.js');
        const { startOverlay, updateOverlay, stopOverlay } = await import('./interfaces/overlay/index.js');
        startOverlay();

        voiceSession.onStateChange((state) => {
          broadcastVoiceState(state);
          updateOverlay(state);
        });

        ctx.lifecycle.onShutdown(() => {
          voiceSession.deactivate();
          hotkey.destroy();
          stopOverlay();
        });

        const modeLabel = voiceMode === 'hold'
          ? 'Voice: зажмите Ctrl+Shift+D и говорите, отпустите — обработка'
          : 'Voice: Ctrl+Shift+D для включения, скажите "Дариус" для команды';
        console.log(modeLabel);
      } catch (err) {
        ctx.logger.warn({ err: err instanceof Error ? err.message : err }, 'Voice init failed, running without voice');
      }
    } else if (opts.voice) {
      ctx.logger.info('Voice disabled: ELEVENLABS_API_KEY not set');
    }

    console.log(`Darius UI: http://127.0.0.1:${port}`);
    console.log('Press Ctrl+C to stop');
  });

const startup = program
  .command('startup')
  .description('Manage Windows startup registration');

startup
  .command('enable')
  .description('Register Darius to start with Windows')
  .action(async () => {
    const ctx = await bootstrap();
    const { enableStartup } = await import('./app/startup/index.js');
    enableStartup();
    console.log('Darius will now start with Windows.');
    await ctx.lifecycle.shutdown();
  });

startup
  .command('disable')
  .description('Remove Darius from Windows startup')
  .action(async () => {
    const ctx = await bootstrap();
    const { disableStartup } = await import('./app/startup/index.js');
    disableStartup();
    console.log('Darius removed from Windows startup.');
    await ctx.lifecycle.shutdown();
  });

startup
  .command('status')
  .description('Check if Darius is registered for Windows startup')
  .action(async () => {
    const ctx = await bootstrap();
    const { isStartupEnabled } = await import('./app/startup/index.js');
    const enabled = isStartupEnabled();
    console.log(`Startup: ${enabled ? 'enabled' : 'disabled'}`);
    await ctx.lifecycle.shutdown();
  });

program
  .command('status')
  .description('Show application status and metrics')
  .action(async () => {
    const ctx = await bootstrap();
    const { getMetricsSnapshot } = await import('./infrastructure/metrics.js');
    const m = getMetricsSnapshot();

    console.log(`State: ${ctx.lifecycle.getState()}`);
    console.log(`Language: ${ctx.config.language}`);
    console.log(`Log level: ${ctx.config.logging.level}`);
    const providers = Object.entries(ctx.config.providers)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);
    console.log(`Providers: ${providers.length > 0 ? providers.join(', ') : 'none configured'}`);
    console.log(`\nMetrics:`);
    console.log(`  Startups: ${m.startupCount}`);
    console.log(`  Last startup: ${m.lastStartupAt || 'never'} (${m.lastStartupDurationMs}ms)`);
    for (const [id, p] of Object.entries(m.providerFetches)) {
      const avg = p.success > 0 ? Math.round(p.totalMs / (p.success + p.failure)) : 0;
      console.log(`  Provider ${id}: ${p.success} ok, ${p.failure} fail, avg ${avg}ms`);
    }
    if (Object.keys(m.commandsExecuted).length > 0) {
      console.log(`  Commands: ${JSON.stringify(m.commandsExecuted)}`);
    }
    await ctx.lifecycle.shutdown();
  });

program
  .command('config-validate')
  .description('Validate configuration file')
  .action(async () => {
    try {
      const ctx = await bootstrap();
      console.log('Config: valid');
      const providers = Object.entries(ctx.config.providers)
        .filter(([, v]) => v !== undefined)
        .map(([k]) => k);
      console.log(`Providers configured: ${providers.length > 0 ? providers.join(', ') : 'none'}`);

      const checks: string[] = [];
      if (ctx.config.providers.notion && !process.env['NOTION_API_KEY']) {
        checks.push('Notion configured but NOTION_API_KEY not set');
      }
      if (!process.env['ELEVENLABS_API_KEY']) {
        checks.push('ELEVENLABS_API_KEY not set (voice will be disabled)');
      }
      if (checks.length > 0) {
        console.log('\nWarnings:');
        for (const c of checks) console.log(`  - ${c}`);
      }
      await ctx.lifecycle.shutdown();
    } catch (err) {
      console.error(`Config error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command('providers-test')
  .description('Test all configured providers')
  .action(async () => {
    const ctx = await bootstrap();

    const tests: Array<{ name: string; fn: () => Promise<void> }> = [];

    if (ctx.config.providers.weather) {
      tests.push({
        name: 'weather (wttr.in)',
        fn: async () => {
          const wc = ctx.config.providers.weather!;
          const { WeatherProvider } = await import('./modules/providers/weather/index.js');
          const p = new WeatherProvider(wc);
          const result = await p.fetch();
          console.log(`    ${result.data.temperatureC}°C, ${result.data.condition}`);
        },
      });
    }

    tests.push({
      name: 'system',
      fn: async () => {
        const { SystemProvider } = await import('./modules/providers/system/index.js');
        const p = new SystemProvider();
        const result = await p.fetch();
        console.log(`    ${result.data.dayOfWeekRu}, online: ${result.data.isOnline}`);
      },
    });

    for (const test of tests) {
      const start = performance.now();
      try {
        process.stdout.write(`  ${test.name}... `);
        await test.fn();
        console.log(`OK (${Math.round(performance.now() - start)}ms)`);
      } catch (err) {
        console.log(`FAIL (${err instanceof Error ? err.message : err})`);
      }
    }

    await ctx.lifecycle.shutdown();
  });

const notion = program
  .command('notion')
  .description('Notion integration tools');

notion
  .command('discover')
  .description('Discover Notion database schema and auto-detect field mapping')
  .action(async () => {
    const ctx = await bootstrap();
    const nc = ctx.config.providers.notion;
    if (!nc || !process.env['NOTION_API_KEY']) {
      console.error('Notion not configured. Set databaseId in config.yaml and NOTION_API_KEY in .env');
      await ctx.lifecycle.shutdown();
      return;
    }

    try {
      const { NotionProvider } = await import('./modules/providers/notion/index.js');
      const provider = new NotionProvider(nc);
      const schema = await provider.discoverSchema();

      console.log('\nNotion database fields:');
      console.log('─'.repeat(50));
      for (const field of schema) {
        console.log(`  ${field.name.padEnd(25)} ${field.type}`);
      }
      console.log('─'.repeat(50));
      console.log('\nAdd to config.yaml under providers.notion.fieldMapping:');
      console.log('  fieldMapping:');
      console.log('    title: "Name"       # property with type "title"');
      console.log('    status: "Status"     # property with type "status" or "select"');
      console.log('    priority: "Priority" # property with type "select" or "number"');
      console.log('    due: "Due"           # property with type "date"');
      console.log('    tags: "Tags"         # property with type "multi_select"');
    } catch (err) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
    }
    await ctx.lifecycle.shutdown();
  });

program.parse();

// --- Factories ---

function createHandler(ctx: AppContext): CommandHandler {
  return new CommandHandler(ctx, {
    tasks: () => createNotionProvider(ctx.config),
    meetings: () => createCalendarProvider(ctx.config),
    weather: () => createWeatherProvider(ctx.config),
  });
}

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
