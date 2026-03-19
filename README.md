# Darius

Local-first desktop orchestration assistant for Windows. Aggregates tasks, meetings, weather, and system context into a daily briefing and executes commands through CLI, UI, and voice.

## Quick Start

```bash
pnpm install
pnpm dev -- briefing    # generate daily briefing
pnpm dev -- status      # show app status
pnpm dev -- --version   # show version
pnpm test               # run tests
```

## Architecture

```
src/
  app/                  — bootstrap, lifecycle management
  core/
    domain/             — Task, Meeting, WeatherSnapshot, DailyContext, DailyBriefing
    contracts/          — ContextProvider<T> interface
    errors/             — AppError, ProviderError, ConfigError
  modules/
    briefing/           — BriefingGenerator, console formatter
    providers/
      notion/           — tasks from Notion API
      calendar/         — meetings from ICS URL
      weather/          — weather from wttr.in (free, no key)
      system/           — time, day of week, online status
      context-aggregator.ts — parallel fetch with graceful degradation
    commands/           — (Phase 2) command router
  infrastructure/
    config/             — YAML config + zod validation + env interpolation
    logging/            — pino structured logger
    persistence/        — lowdb JSON file store
    cache/              — TTL cache
  interfaces/
    cli/                — (planned) extended CLI commands
```

## Configuration

Copy `.env.example` to `.env` and fill in your keys:

```bash
cp .env.example .env
```

Edit `config/config.yaml` to enable providers:

```yaml
providers:
  weather:
    city: Moscow           # no API key needed (wttr.in)
  notion:
    databaseId: ${NOTION_DATABASE_ID}
  calendar:
    icsUrl: ${CALENDAR_ICS_URL}
```

## Providers

| Provider | Source | Auth | Free |
|----------|--------|------|------|
| Weather | wttr.in | none | yes |
| Tasks | Notion API | API key in `.env` | yes |
| Calendar | ICS URL | URL in config | yes |
| System | local OS | none | yes |

All providers are optional — if one fails or is not configured, the briefing still works with available data.

## Tech Stack

- **Runtime:** Node.js + TypeScript (strict mode)
- **Config:** YAML + zod validation + dotenv
- **Logging:** pino (structured, pretty output)
- **Persistence:** lowdb (JSON file)
- **CLI:** commander
- **Tests:** vitest

## Roadmap

- [x] Phase 0 — Project skeleton, config, logging, persistence, lifecycle
- [x] Phase 1 — Briefing core (providers, aggregator, generator)
- [ ] Phase 2 — Command router (text commands via CLI)
- [ ] Phase 3 — UI + tray (localhost web + system tray)
- [ ] Phase 4 — Startup automation (Windows autostart)
- [ ] Phase 5 — Voice MVP (hotkey + STT/TTS)
- [ ] Phase 6 — Profiles (workflow automation)
- [ ] Phase 7 — Hardening (tests, retries, metrics)
