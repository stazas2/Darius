# Darius

Local-first desktop orchestration assistant for Windows. Aggregates tasks, meetings, weather, and system context into a daily briefing. Supports text commands via CLI and web UI, and voice commands with wake word "Дариус".

## Quick Start

```bash
pnpm install
```

Set up `.env` (copy from `.env.example`):

```bash
cp .env.example .env
# Fill in ELEVENLABS_API_KEY for voice features
```

Run:

```bash
npx tsx src/cli.ts briefing             # daily briefing in console
npx tsx src/cli.ts ask "какая погода?"  # text command
npx tsx src/cli.ts serve                # web UI + tray + voice
npx tsx src/cli.ts serve --no-voice     # without voice
npx tsx src/cli.ts status               # app status + metrics
npx tsx src/cli.ts providers-test       # test all providers
npx tsx src/cli.ts config-validate      # validate config
npx tsx src/cli.ts startup enable       # register Windows autostart
pnpm test                               # run 42 tests
```

## Voice

When running `serve` with `ELEVENLABS_API_KEY` set:

- **Ctrl+Shift+D** toggles voice mode on/off
- Say **"Дариус"** followed by a command (e.g. "Дариус, какая погода?")
- Beep confirms wake word detection
- Response is spoken back via TTS (ElevenLabs, with edge-tts fallback)
- Desktop overlay circle shows current state (green = listening, blue = speaking, etc.)

Voice features require no external dependencies (audio recording via Windows winmm.dll, playback via PowerShell).

## Architecture

```
src/
  app/                      — bootstrap, lifecycle, startup (autostart, instance guard)
  core/
    domain/                 — Task, Meeting, WeatherSnapshot, DailyContext, DailyBriefing
    contracts/              — ContextProvider<T> interface
    errors/                 — AppError, ProviderError, ConfigError
  modules/
    briefing/               — BriefingGenerator, console formatter
    commands/               — CommandRouter (regex intent matching), CommandHandler
    providers/
      notion/               — tasks from Notion API
      calendar/             — meetings from ICS URL
      weather/              — weather from wttr.in (free, no key)
      system/               — time, day of week, online status
      context-aggregator.ts — parallel fetch with graceful degradation
    voice/
      stt-adapter.ts        — ElevenLabs Speech-to-Text
      tts-adapter.ts        — ElevenLabs TTS + edge-tts fallback
      audio-recorder.ts     — mic recording via PowerShell/winmm.dll
      audio-player.ts       — playback via PowerShell MediaPlayer
      voice-session.ts      — continuous listening, wake word, state machine
      hotkey.ts             — global Ctrl+Shift+D via uiohook-napi
      speech-text.ts        — symbol-to-speech normalization
      audio-feedback.ts     — beep on wake word detection
  infrastructure/
    config/                 — YAML config + zod validation + env interpolation
    logging/                — pino structured logger
    persistence/            — lowdb JSON file store
    cache/                  — TTL cache with stale-while-revalidate
    retry.ts                — exponential backoff retry
    metrics.ts              — startup/provider/command/STT/TTS tracking
  interfaces/
    web/                    — Fastify REST API + WebSocket + web dashboard
    tray/                   — system tray icon (systray2)
    overlay/                — desktop overlay circle (WinForms via PowerShell)
```

## Configuration

Edit `config/config.yaml`:

```yaml
language: ru
dataDir: ./data
logging:
  level: info
  pretty: true
providers:
  weather:
    city: Moscow
    cacheTtlMs: 1800000
  # notion:
  #   databaseId: ${NOTION_DATABASE_ID}
  # calendar:
  #   icsUrl: ${CALENDAR_ICS_URL}
```

Environment variables (`.env`):

```
ELEVENLABS_API_KEY=...    # required for voice
NOTION_API_KEY=...        # required for Notion provider
```

## Providers

| Provider | Source | Auth | Free |
|----------|--------|------|------|
| Weather | wttr.in | none | yes |
| Tasks | Notion API | API key in `.env` | yes |
| Calendar | ICS URL | URL in config | yes |
| System | local OS | none | yes |

All providers are optional. If one fails, the system returns partial data with warnings.

## Tech Stack

- **Runtime:** Node.js + TypeScript (strict mode)
- **Config:** YAML + zod validation + dotenv
- **Logging:** pino (structured, pretty output)
- **Persistence:** lowdb (JSON file)
- **Cache:** TTL with stale-while-revalidate
- **CLI:** commander
- **Web:** Fastify + WebSocket
- **Voice:** ElevenLabs STT/TTS, edge-tts fallback, uiohook-napi
- **UI:** system tray (systray2), desktop overlay (WinForms), web dashboard
- **Tests:** vitest (42 tests)

## Roadmap

- [x] Phase 0 — Project skeleton, config, logging, persistence, lifecycle
- [x] Phase 1 — Briefing core (providers, aggregator, generator)
- [x] Phase 2 — Command router (text commands via CLI)
- [x] Phase 3 — UI + tray (localhost web + system tray)
- [x] Phase 4 — Startup automation (Windows autostart, instance guard)
- [x] Phase 5 — Voice MVP (wake word, STT/TTS, overlay, continuous listening)
- [ ] Phase 6 — Profiles (workflow automation)
- [x] Phase 7 — Hardening (retry, stale cache, diagnostics, metrics)
