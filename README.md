# Darius

Local-first desktop voice assistant for Windows. Aggregates tasks, meetings, weather, and system context into a daily briefing. Two voice modes: push-to-talk and continuous listening with wake word "Дариус". Web dashboard, system tray, desktop overlay.

## Quick Start

```bash
pnpm install
```

Set up `.env` (copy from `.env.example`):

```bash
cp .env.example .env
# Fill in ELEVENLABS_API_KEY for voice features
# Fill in NOTION_API_KEY + databaseId for Notion tasks
```

Run:

```bash
npx tsx src/cli.ts serve                # main mode: web UI + tray + voice
npx tsx src/cli.ts serve --no-voice     # without voice
npx tsx src/cli.ts briefing             # daily briefing in console
npx tsx src/cli.ts ask "какая погода?"  # text command
npx tsx src/cli.ts status               # app status + metrics
npx tsx src/cli.ts providers-test       # test all providers
npx tsx src/cli.ts config-validate      # validate config
npx tsx src/cli.ts notion discover      # discover Notion DB fields
npx tsx src/cli.ts startup enable       # register Windows autostart
pnpm test                               # run tests
```

## Voice

Two modes, set in `config/config.yaml` → `voice.mode`:

### Hold mode (default)
- **Зажмите Ctrl+Shift+D** и говорите
- **Отпустите** — Darius обрабатывает команду и отвечает голосом
- Не нужен wake word — всё что сказано идёт как команда

### Continuous mode
- **Ctrl+Shift+D** включает/выключает режим
- Darius слушает постоянно, ждёт wake word **"Дариус"**
- "Дариус, какая погода?" → ответ голосом

### Общее
- Beep подтверждает распознавание
- Ответ озвучивается через TTS (ElevenLabs, edge-tts fallback)
- Desktop overlay показывает состояние (зелёный = слушает, синий = говорит)
- Переключение режима голосом: "Дариус, переключи режим"
- Нет внешних зависимостей для записи (winmm.dll через PowerShell)

## Notion Integration

Notion provider поддерживает динамический маппинг полей:

1. Запустите `npx tsx src/cli.ts notion discover` для просмотра полей вашей БД
2. Provider автоматически определяет поля по названиям (Name, Status, Due...)
3. Или задайте маппинг вручную в `config.yaml`:

```yaml
providers:
  notion:
    databaseId: ${NOTION_DATABASE_ID}
    fieldMapping:
      title: "Название задачи"
      status: "Статус"
      priority: "Приоритет"
      due: "Дедлайн"
      tags: "Теги"
```

## Architecture

```
src/
  app/                      — bootstrap, lifecycle, startup
  core/
    domain/                 — Task, Meeting, WeatherSnapshot, DailyContext
    contracts/              — ContextProvider<T> interface
    errors/                 — AppError, ProviderError, ConfigError
  modules/
    briefing/               — BriefingGenerator, console formatter
    commands/               — CommandRouter (intent matching), CommandHandler
    providers/
      notion/               — tasks from Notion API (dynamic field mapping)
      calendar/             — meetings from ICS URL
      weather/              — weather from wttr.in (free, no key)
      system/               — time, day of week, online status
      context-aggregator.ts — parallel fetch with graceful degradation
    voice/
      stt-adapter.ts        — ElevenLabs REST STT
      stt-streaming.ts      — ElevenLabs WebSocket streaming STT (realtime)
      tts-adapter.ts        — ElevenLabs TTS + edge-tts fallback
      audio-recorder.ts     — recording via PowerShell/winmm.dll (hold + fixed)
      audio-stream.ts       — real-time PCM streaming from mic
      audio-player.ts       — playback via PowerShell MediaPlayer
      voice-session.ts      — hold mode + continuous mode, state machine
      hotkey.ts             — global Ctrl+Shift+D press/release via uiohook-napi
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

voice:
  mode: hold       # hold (push-to-talk) | continuous (wake word)

logging:
  level: info
  pretty: true

providers:
  weather:
    city: Moscow
    cacheTtlMs: 1800000
  # notion:
  #   databaseId: ${NOTION_DATABASE_ID}
  #   fieldMapping:     # optional — auto-detects if omitted
  #     title: "Name"
  #     status: "Status"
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
- **Voice:** ElevenLabs STT/TTS (REST + WebSocket streaming), edge-tts fallback, uiohook-napi
- **UI:** system tray (systray2), desktop overlay (WinForms), web dashboard
- **Tests:** vitest

## Roadmap

- [x] Phase 0 — Project skeleton, config, logging, persistence, lifecycle
- [x] Phase 1 — Briefing core (providers, aggregator, generator)
- [x] Phase 2 — Command router (text commands via CLI)
- [x] Phase 3 — UI + tray (localhost web + system tray)
- [x] Phase 4 — Startup automation (Windows autostart, instance guard)
- [x] Phase 5 — Voice MVP (STT/TTS, hotkey, continuous listening)
- [ ] Phase 6 — Profiles (workflow automation)
- [x] Phase 7 — Hardening (retry, stale cache, diagnostics, metrics)
- [x] Voice polish — push-to-talk, WebSocket streaming STT, overlay, mode switching
- [x] Notion — dynamic field mapping, schema discovery
