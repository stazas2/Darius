# Darius — план проекта (подробный markdown для AI-агента / VSCode)

## 1. Краткое описание

**Darius** — локальный desktop-assistant / orchestration layer для Windows, который запускается при старте ПК, собирает контекст из внешних сервисов и локальной системы, формирует утренний briefing и выполняет команды после ключевого слова **«Дариус»**.

На первом этапе проект не должен пытаться быть «полноценным AGI-ассистентом». Его задача — быть **надёжным локальным оркестратором**: показывать планы, встречи и задачи, запускать профили, открывать нужные приложения и выполнять заранее описанные workflow.

---

## 2. Главная идея

При включении компьютера:

1. запускается локальный сервис Darius;
2. подтягивает задачи, встречи, погоду и дополнительные источники;
3. строит **briefing на сегодня**;
4. отображает briefing в UI;
5. при необходимости озвучивает briefing;
6. слушает команды после wake word **«Дариус»**;
7. по команде активирует профиль (`work`, `study`, `focus`, `evening`) или выполняет отдельные действия.

Пример UX:

> Доброе утро. Сейчас 08:30. Сегодня у вас 4 задачи, 2 встречи, первая встреча в 10:00. На улице 12°C. Вчера вы закрыли 3 задачи. С чего хотите начать?

---

## 3. Цели проекта

### 3.1. Бизнес-цель / смысл

Сделать персонального ассистента, который:
- экономит время на старте дня;
- автоматически собирает контекст из разных систем;
- уменьшает переключение между приложениями;
- помогает запускать рабочие режимы одним голосовым или текстовым действием.

### 3.2. Инженерная цель

Собрать проект так, чтобы он выглядел как **middle backend / orchestration system**, а не как скрипт-открывалка вкладок.

### 3.3. Что должно ощущаться в архитектуре

В проекте должны явно читаться:
- provider-based architecture;
- config-driven workflows;
- execution engine;
- нормальная доменная модель;
- fault tolerance;
- local persistence;
- structured logging;
- roadmap для расширения.

---

## 4. Основные сценарии использования

### 4.1. Morning briefing

Пользователь включает ПК → Darius автоматически запускается → собирает:
- задачи на сегодня;
- встречи из календаря;
- погоду;
- краткий итог вчерашнего дня;
- важные напоминания.

После этого Darius:
- показывает briefing в UI;
- при включённой озвучке говорит его голосом;
- предлагает 2–4 быстрых действия.

### 4.2. Активация профиля

Команда:
- `Дариус, включи рабочий режим`
- `Дариус, открой профиль study`

Результат:
- открываются нужные приложения;
- открываются нужные вкладки;
- при необходимости выполняются shell-команды;
- запускаются локальные dev-tool workflows.

### 4.3. Вопросы по сегодняшнему дню

Команды:
- `Дариус, что у меня сегодня?`
- `Дариус, какие встречи?`
- `Дариус, какие срочные задачи?`

Результат:
- ассистент отвечает на основе уже собранного контекста;
- при отсутствии свежих данных вызывает нужные provider-ы.

### 4.4. Точечные действия

Команды:
- `Дариус, открой первую задачу`
- `Дариус, открой Notion`
- `Дариус, открой GitHub и почту`
- `Дариус, включи фокус-режим`

### 4.5. Работа без голоса

Пользователь может пользоваться проектом без STT:
- через CLI;
- через tray menu;
- через desktop UI;
- через глобальный hotkey.

Это важно: голосовой слой не должен быть единственным способом взаимодействия.

---

## 5. Scope

### 5.1. Что входит в MVP

В MVP входят:
- автозапуск при старте Windows;
- сбор задач из Notion;
- сбор событий из календаря;
- сбор погоды;
- формирование morning briefing;
- текстовый UI / desktop overlay / простое окно;
- выполнение профилей;
- wake word `Дариус`;
- распознавание голосовой команды после wake word;
- выполнение набора базовых команд;
- локальное хранение конфигов, кэша и истории;
- логирование;
- graceful error handling.

### 5.2. Что не входит в MVP

Не входит:
- полноценный разговорный AI-агент с бесконечным диалогом;
- always-on умный reasoning на все случаи жизни;
- управление любым приложением на экране;
- сложный multi-agent framework;
- 3D / sci-fi UI;
- mobile-приложение;
- удалённый сервер как обязательная часть архитектуры.

### 5.3. Что пойдёт во 2-й этап

Во 2-й этап можно вынести:
- Gmail / email summary;
- Telegram / Slack интеграции;
- execution queue с приоритетами;
- расширенную аналитику;
- suggestion engine;
- plugin SDK;
- user-defined command aliases;
- LLM-based natural language routing.

---

## 6. Ключевые продуктовые принципы

1. **Local-first** — логика оркестрации и выполнение действий должны жить локально.
2. **Fast startup** — утренний briefing не должен висеть вечность.
3. **Graceful degradation** — если один источник недоступен, система всё равно работает.
4. **Deterministic core** — важные действия должны быть предсказуемыми.
5. **Config-driven behavior** — профили и workflows описываются конфигами.
6. **Voice is optional** — голосовой интерфейс дополняет систему, а не ломает её.
7. **Extensible by design** — новые provider-ы и action types должны добавляться без переписывания ядра.

---

## 7. Предположения

> Эти предположения можно менять в следующих итерациях.

- ОС: **Windows** — основная целевая платформа.
- Язык/стек: **Node.js + TypeScript**.
- Wake word: **«Дариус»**.
- STT: **ElevenLabs API**.
- TTS: можно начать с ElevenLabs или с локального TTS как fallback.
- Источник задач: **Notion**.
- Источник календаря: **Google Calendar** (или ICS/другой провайдер через адаптер).
- Источник погоды: любой внешний Weather API через отдельный provider.
- Хранилище состояния: **SQLite** или `better-sqlite3`.
- Конфиги профилей: **YAML** или JSON + валидация через schema.
- UI MVP: простой desktop window / webview / tray app.

---

## 8. Архитектурный подход

Проект нужно строить как **локальную orchestration-platform** со следующими слоями:

1. **Providers layer** — получает данные из внешних систем.
2. **Aggregation layer** — собирает единый контекст дня.
3. **Briefing layer** — формирует текст/структуру утреннего отчёта.
4. **Command layer** — распознаёт намерение пользователя.
5. **Execution layer** — исполняет действия и профили.
6. **Persistence layer** — хранит состояние, конфиги, кэш, историю.
7. **Interface layer** — UI, CLI, voice, hotkeys, tray.

---

## 9. Высокоуровневая схема модулей

```text
[Darius App]
 ├─ Startup Manager
 ├─ Context Aggregator
 │   ├─ Notion Provider
 │   ├─ Calendar Provider
 │   ├─ Weather Provider
 │   ├─ Daily Summary Provider
 │   └─ System Provider
 ├─ Briefing Generator
 ├─ Voice Layer
 │   ├─ Wake Word Detector
 │   ├─ Speech Recognition Adapter (ElevenLabs)
 │   └─ Speech Synthesis Adapter
 ├─ Command Router
 ├─ Profile Engine
 ├─ Action Executor
 ├─ Persistence
 │   ├─ Config Store
 │   ├─ Cache Store
 │   ├─ History Store
 │   └─ Preferences Store
 ├─ UI Layer
 │   ├─ Desktop Window
 │   ├─ Tray Menu
 │   └─ Optional CLI
 └─ Logging / Metrics
```

---

## 10. Доменные сущности

### 10.1. Task

```ts
Task {
  id: string
  source: 'notion' | 'calendar' | 'local' | string
  title: string
  status: 'todo' | 'in_progress' | 'done' | 'blocked' | string
  priority?: 'low' | 'medium' | 'high' | 'urgent'
  dueAt?: string
  tags: string[]
  profileTags: string[]
  url?: string
}
```

### 10.2. Meeting

```ts
Meeting {
  id: string
  title: string
  startAt: string
  endAt: string
  location?: string
  url?: string
  attendees?: string[]
  source: string
}
```

### 10.3. WeatherSnapshot

```ts
WeatherSnapshot {
  temperatureC: number
  condition: string
  windKph?: number
  fetchedAt: string
  source: string
}
```

### 10.4. DailyContext

```ts
DailyContext {
  generatedAt: string
  tasks: Task[]
  meetings: Meeting[]
  weather?: WeatherSnapshot
  yesterdaySummary?: YesterdaySummary
  suggestedActions: SuggestedAction[]
}
```

### 10.5. Profile

```ts
Profile {
  id: string
  name: string
  description?: string
  triggers?: ProfileTrigger[]
  actions: Action[]
  conditions?: Condition[]
  enabled: boolean
}
```

### 10.6. Action

```ts
Action =
  | OpenUrlAction
  | LaunchAppAction
  | RunCommandAction
  | ShowMessageAction
  | SpeakTextAction
  | WaitAction
  | GroupAction
  | ConditionalAction
```

### 10.7. Execution

```ts
Execution {
  id: string
  type: 'profile_run' | 'command' | 'startup_briefing'
  status: 'pending' | 'running' | 'completed' | 'failed' | 'partial'
  startedAt: string
  finishedAt?: string
  triggeredBy: 'startup' | 'voice' | 'cli' | 'ui' | 'scheduler'
  errors: ExecutionError[]
}
```

---

## 11. Компоненты системы

## 11.1. Startup Manager

Отвечает за:
- регистрацию автозапуска в Windows;
- запуск фонового процесса;
- определение режима запуска (`silent`, `briefing`, `debug`);
- защиту от двойного старта;
- orchestration порядка запуска модулей.

### Обязательное поведение
- при повторном запуске не плодить второй инстанс;
- уметь стартовать без UI в headless-режиме;
- иметь `startup timeout`, чтобы система не зависала при одном медленном provider-е.

---

## 11.2. Provider Layer

Каждый источник данных — отдельный провайдер с единым контрактом.

### Базовый интерфейс

```ts
interface ContextProvider<T> {
  id: string
  isEnabled(): Promise<boolean>
  fetch(input: ProviderInput): Promise<ProviderResult<T>>
}
```

### Провайдеры MVP

#### NotionProvider
Отвечает за:
- получение задач на сегодня;
- фильтрацию по статусу, due date, тегам, профилям;
- нормализацию ответа Notion в доменную модель `Task`.

#### CalendarProvider
Отвечает за:
- получение встреч на сегодня;
- нормализацию в `Meeting`;
- выделение ближайшей встречи;
- группировку по времени.

#### WeatherProvider
Отвечает за:
- получение текущей погоды;
- нормализацию единиц;
- кэширование ответа.

#### YesterdaySummaryProvider
На старте может быть локальным:
- берёт историю выполненных действий;
- считает, что запускалось вчера;
- кратко summarise-ит день.

#### SystemProvider
Даёт локальную информацию:
- текущее время;
- день недели;
- состояние сети;
- возможно, заряд батареи / активный пользователь / системные метрики.

---

## 11.3. Context Aggregator

Отвечает за сбор единого `DailyContext`.

### Обязанности
- параллельно вызывает нужные provider-ы;
- умеет работать с таймаутами;
- принимает частичный результат;
- собирает единый контекст;
- помечает freshness данных;
- отдаёт результат дальше в Briefing Generator.

### Правила
- один упавший provider не должен валить всё утро;
- результат должен содержать `warnings`, если часть данных недоступна;
- для медленных provider-ов использовать кэш и stale-while-revalidate подход.

---

## 11.4. Briefing Generator

Из `DailyContext` строит понятный отчёт.

### Виды выходных данных
- `briefing.text` — текст для UI;
- `briefing.speechText` — чуть более естественный текст для озвучки;
- `briefing.cards` — структурированные блоки для UI;
- `briefing.quickActions` — кнопки и suggested actions.

### Что должно быть в briefing
- текущее время;
- краткое приветствие;
- число задач на сегодня;
- число встреч и ближайшая встреча;
- погода;
- короткий summary вчера;
- 2–4 предложения действий.

### Важно
Текст для TTS и текст для UI должны быть разными.
- UI-текст может быть компактным.
- Озвучка должна звучать естественно и без канцелярщины.

---

## 11.5. Voice Layer

### Подмодули
- Wake Word Detector
- Audio Capture
- STT Adapter
- TTS Adapter
- Voice Session Manager

### Wake Word Detector
Отвечает за:
- ожидание ключевого слова `Дариус`;
- начало короткой voice-session после срабатывания;
- отсечение случайного шума;
- ограничение длины слушания после wake word.

### Voice Session Flow
1. idle listening;
2. услышан wake word;
3. сигнал пользователю (звук / UI indicator);
4. запись команды;
5. отправка audio chunk / файла на STT;
6. получение текста;
7. route команды;
8. выполнение;
9. ответ текстом/голосом;
10. возврат в idle.

### Требования
- голосовой ввод не должен работать вечно без таймаутов;
- нужно ограничить длину команды;
- нужны защиты от самоподхвата собственного TTS;
- нужно иметь fallback: manual input, если STT недоступен.

---

## 11.6. Speech Recognition Adapter (ElevenLabs)

### Роль
Адаптер, который из аудио получает текст команды.

### Обязательные свойства адаптера
- изолировать конкретный API-провайдер от остального приложения;
- уметь работать в streaming или batch-режиме;
- скрывать детали авторизации, форматов и ошибок;
- нормализовать ответ в единый `TranscriptionResult`.

### Минимальный контракт

```ts
interface SpeechToTextService {
  transcribe(input: AudioInput): Promise<TranscriptionResult>
}
```

### Нужно продумать
- realtime vs push-to-talk режим;
- таймаут распознавания;
- поведение при плохом интернете;
- retries;
- limit на размер / длину аудио;
- нормализацию русских и английских команд.

### Замечание
Внутри приложения нужен **обязательный adapter layer**. Нельзя размазывать вызовы ElevenLabs по всему проекту.

---

## 11.7. Speech Synthesis / TTS Adapter

### Зачем нужен отдельный слой
Чтобы:
- можно было менять TTS-провайдера;
- можно было иметь local fallback;
- можно было выключать озвучку без влияния на core logic.

### Минимальный контракт

```ts
interface TextToSpeechService {
  speak(text: string, options?: SpeakOptions): Promise<void>
}
```

### Поведение
- не читать длинные полотна;
- поддерживать cancel текущей озвучки;
- не накладывать аудио поверх новой команды;
- иметь приоритет коротких системных реплик.

---

## 11.8. Command Router

Принимает текст команды и преобразует его в `Intent`.

### Подход к MVP
На первом этапе не нужен сложный LLM-routing. Достаточно:
- правил;
- словаря команд;
- regex / keyword matching;
- intent parser с нормализацией.

### Примеры интентов
- `get_today_overview`
- `get_meetings_today`
- `get_tasks_today`
- `run_profile`
- `open_first_task`
- `open_app`
- `open_url`
- `stop_speaking`
- `repeat_briefing`

### Пример контракта

```ts
Intent {
  type: string
  confidence: number
  entities: Record<string, unknown>
  rawText: string
}
```

### Принцип
- если confidence низкий, команда не выполняется слепо;
- лучше спросить уточнение или показать варианты;
- destructive actions должны требовать подтверждение.

---

## 11.9. Profile Engine

Профиль — это **декларативный workflow**.

### Профили MVP
- `work`
- `study`
- `focus`
- `evening`

### Что должен уметь профиль
- запускать приложения;
- открывать URL;
- открывать конкретные проекты/папки;
- выполнять shell-команды;
- ставить паузы между действиями;
- учитывать условия;
- пропускать уже запущенные приложения;
- логировать execution result.

### Пример YAML-конфига

```yaml
id: work
name: Work Mode
enabled: true
conditions:
  - type: weekday_in
    values: [mon, tue, wed, thu, fri]
actions:
  - type: open_url
    url: https://mail.google.com
  - type: open_url
    url: https://github.com
  - type: launch_app
    path: C:/Users/You/AppData/Local/Programs/Cursor/Cursor.exe
    skipIfRunning: true
  - type: run_command
    command: pnpm dev
    cwd: C:/projects/my-app
```

---

## 11.10. Action Executor

Исполняет конкретные действия.

### Action types для MVP
- `open_url`
- `launch_app`
- `run_command`
- `wait`
- `show_message`
- `speak_text`
- `open_file`
- `group`
- `conditional`

### Требования к executor-у
- последовательное выполнение;
- опциональное параллельное выполнение для независимых действий;
- таймауты;
- retry policy для безопасных операций;
- частичная успешность;
- отчёт об исполнении.

### Execution Result
Каждое действие должно отдавать:
- статус;
- длительность;
- ошибку;
- metadata.

---

## 11.11. Persistence Layer

### Что хранить
- пользовательские настройки;
- список профилей;
- execution history;
- кэш задач / погоды / календаря;
- last successful briefing;
- состояние voice preferences;
- возможно — последние распознанные команды.

### Таблицы / сущности хранения
- `profiles`
- `executions`
- `execution_steps`
- `briefings`
- `provider_cache`
- `preferences`
- `command_history`

### Почему это важно
Без persistence проект будет выглядеть как набор вызовов API, а не как нормальная система.

---

## 11.12. UI Layer

### MVP UI
На первом этапе достаточно простого UI:
- окно с утренним briefing;
- quick actions;
- индикатор микрофона;
- индикатор активного режима;
- кнопка повторить briefing;
- кнопка включить профиль.

### Альтернативы
1. Electron
2. Tauri
3. простой web UI + локальный runtime

### Принцип
UI не должен содержать business logic. Вся логика — в core/service слоях.

---

## 11.13. CLI / Debug Interface

Обязательно иметь CLI-команды для разработки и отладки.

### Примеры
- `darius briefing`
- `darius profile run work`
- `darius providers test`
- `darius voice once`
- `darius config validate`
- `darius debug startup`

Это резко упрощает разработку и тестирование.

---

## 12. Состояния приложения

```text
BOOTING
  -> INITIALIZING
  -> READY
  -> LISTENING_WAKE_WORD
  -> RECORDING_COMMAND
  -> TRANSCRIBING
  -> ROUTING_COMMAND
  -> EXECUTING_ACTIONS
  -> RESPONDING
  -> READY

Error states:
  -> DEGRADED_MODE
  -> PROVIDER_FAILURE
  -> VOICE_FAILURE
```

### Важно
Нужно явно моделировать состояния, иначе voice + startup + UI очень быстро превратятся в хаос.

---

## 13. Командная модель

### 13.1. Канонический формат команды

После wake word пользователь произносит намерение:
- `Дариус, что у меня на сегодня?`
- `Дариус, включи рабочий режим`
- `Дариус, открой первую задачу`
- `Дариус, повтори отчёт`

### 13.2. Нормализация
Нужно:
- убрать wake word;
- убрать вводные слова;
- привести регистр;
- нормализовать формы слов;
- сохранить исходный текст отдельно.

### 13.3. Категории команд

#### Информационные
- планы на день
- встречи
- задачи
- погода
- summary вчера

#### Исполняющие
- запуск профиля
- запуск приложения
- открытие ссылки
- запуск команды

#### Управляющие
- стоп
- повторить
- выключить голос
- открыть настройки

---

## 14. Daily Briefing Contract

```ts
DailyBriefing {
  title: string
  greeting: string
  timeText: string
  weatherText?: string
  tasksSummary: {
    total: number
    urgent: number
    topTasks: string[]
  }
  meetingsSummary: {
    total: number
    nextMeeting?: string
  }
  yesterdaySummary?: string
  quickActions: QuickAction[]
  speechText: string
}
```

### Принципы генерации briefing
- кратко;
- по делу;
- без перегруза цифрами;
- сначала то, что важно сегодня;
- отдельно выделять ближайшее обязательство;
- quick actions должны вести к действиям, а не просто дублировать текст.

---

## 15. Конфиги

### 15.1. Какие конфиги нужны
- `app.config.yaml`
- `profiles/*.yaml`
- `providers/*.yaml`
- `voice.config.yaml`
- `commands.config.yaml`

### 15.2. Что должно быть в app config
- startup mode;
- включена ли озвучка;
- язык;
- таймауты провайдеров;
- политика кэширования;
- путь до data directory;
- уровень логирования.

### 15.3. Что должно быть в voice config
- wake word;
- provider;
- чувствительность;
- длительность listening window;
- поведение после таймаута;
- voice output on/off.

### 15.4. Валидация конфигов
Обязательно использовать schema validation.
Ошибка конфига должна быть:
- явной;
- понятной;
- с указанием файла и поля.

---

## 16. Ошибки и деградация

### 16.1. Принцип
Система должна не падать, а **деградировать управляемо**.

### 16.2. Примеры деградации
- Notion недоступен → показать старый кэш и warning;
- Calendar недоступен → briefing без встреч;
- Weather API недоступен → briefing без погоды;
- STT недоступен → голос выключен, UI/CLI живы;
- TTS недоступен → текстовый режим;
- один action profile-а падает → остальные выполняются, если это разрешено политикой.

### 16.3. Политики выполнения
Для каждого workflow нужна политика:
- `fail_fast`
- `continue_on_error`
- `retry_safe_actions`

---

## 17. Логирование и наблюдаемость

### 17.1. Structured logs
Логи должны быть структурированными.

### Поля логов
- timestamp
- level
- module
- executionId
- actionId
- message
- metadata

### 17.2. Что логировать
- startup sequence;
- время ответа provider-ов;
- генерацию briefing;
- распознанные команды;
- route интентов;
- запуск профилей;
- ошибки;
- retries;
- fallback modes.

### 17.3. Метрики
Минимально полезно считать:
- startup duration;
- provider latency;
- count of failed executions;
- count of successful commands;
- STT success rate;
- TTS latency.

---

## 18. Безопасность

### 18.1. Секреты
API keys нельзя хранить в коде.
Использовать:
- `.env`;
- encrypted local store при необходимости;
- document how to rotate keys.

### 18.2. Ограничение опасных действий
Команды, которые могут:
- удалить файлы;
- запускать destructive shell-команды;
- закрывать процессы;
- менять системные настройки,

должны быть либо выключены в MVP, либо требовать явного подтверждения.

### 18.3. Принцип least privilege
Не давать приложению больше системных прав, чем нужно.

---

## 19. Почему проект выглядит как middle backend, а не как toy

Проект нужно строить и презентовать как:
- config-driven orchestration engine;
- provider-based integration platform;
- local execution runtime;
- command routing and action execution system.

Нужно избегать позиционирования:
- «ботик, который говорит доброе утро»;
- «скрипт, который открывает вкладки».

---

## 20. Технический стек (рекомендуемый)

### Core
- Node.js
- TypeScript
- pnpm

### Конфиги и валидация
- zod
- yaml

### Хранение
- SQLite
- drizzle / prisma / raw layer (на выбор)

### Логи
- pino

### UI
- Electron или Tauri

### Работа с командами и CLI
- commander / yargs

### Планировщик / автозапуск
- Windows Task Scheduler или Startup registration

### Voice
- ElevenLabs STT adapter
- ElevenLabs TTS adapter или fallback TTS

### Тесты
- vitest
- playwright (если будет UI)

---

## 21. Рекомендуемая структура папок

```text
src/
  app/
    bootstrap/
    startup/
    lifecycle/
  core/
    domain/
    contracts/
    errors/
    utils/
  modules/
    briefing/
    commands/
    profiles/
    execution/
    voice/
    providers/
      notion/
      calendar/
      weather/
      system/
      yesterday-summary/
  infrastructure/
    config/
    logging/
    persistence/
    cache/
    env/
    ipc/
  interfaces/
    cli/
    desktop/
    tray/
    hotkeys/
  tests/
```

### Альтернатива
Можно разнести по `domain/application/infrastructure/interfaces`, если хочется более DDD-style структуру.

---

## 22. Детальный roadmap

## Phase 0 — Discovery / Skeleton

### Цель
Собрать каркас приложения и инфраструктуру.

### Задачи
- поднять Node.js + TypeScript проект;
- выбрать package manager;
- настроить линтер/formatter;
- завести env/config loader;
- завести логгер;
- завести SQLite;
- сделать базовую структуру модулей;
- подготовить `README`, `ARCHITECTURE.md`, `ROADMAP.md`.

### Result
Запускается пустое приложение с логами, конфигами и хранилищем.

---

## Phase 1 — Briefing Core

### Цель
Сделать рабочий daily briefing без голоса.

### Задачи
- реализовать `NotionProvider`;
- реализовать `CalendarProvider`;
- реализовать `WeatherProvider`;
- реализовать `ContextAggregator`;
- реализовать `BriefingGenerator`;
- добавить кэш;
- добавить CLI-команду `darius briefing`;
- добавить базовый UI-экран briefing.

### Result
Пользователь может вручную запустить Darius и увидеть briefing на сегодня.

---

## Phase 2 — Profiles and Execution Engine

### Цель
Сделать профили и выполнение действий.

### Задачи
- реализовать `ProfileEngine`;
- реализовать `ActionExecutor`;
- поддержать `open_url`, `launch_app`, `run_command`, `wait`;
- добавить history of executions;
- добавить `continue_on_error` и `fail_fast`;
- добавить CLI-команду `darius profile run <id>`;
- добавить quick action «Запустить рабочий профиль».

### Result
Пользователь может запускать профили вручную и из UI.

---

## Phase 3 — Startup Automation

### Цель
Сделать нормальный автозапуск на старте Windows.

### Задачи
- реализовать `StartupManager`;
- single instance guard;
- режимы запуска;
- delayed startup option;
- восстановление последнего состояния;
- безопасный startup flow;
- измерение startup duration.

### Result
При включении ПК Darius сам запускается и показывает briefing.

---

## Phase 4 — Voice MVP

### Цель
Добавить wake word и базовые голосовые команды.

### Задачи
- реализовать `WakeWordDetector`;
- реализовать `AudioCapture`;
- реализовать `SpeechRecognitionAdapter`;
- реализовать `VoiceSessionManager`;
- добавить набор базовых intent-ов;
- ограничить длину voice-session;
- добавить visual/audio feedback при активации;
- добавить обработку ошибок сети и STT.

### Result
Пользователь может сказать `Дариус, что у меня сегодня?` и получить ответ.

---

## Phase 5 — Voice Response / TTS

### Цель
Сделать озвучку briefing и ответов.

### Задачи
- реализовать `TextToSpeechAdapter`;
- разнести UI-текст и speech-текст;
- добавить управление громкостью / выключением голоса;
- не допускать конфликтов между TTS и listening pipeline;
- добавить команду `Дариус, повтори отчёт`.

### Result
Проект говорит осмысленно и не мешает самому себе.

---

## Phase 6 — Hardening

### Цель
Превратить MVP в стабильный продукт.

### Задачи
- интеграционные тесты;
- нормальная стратегия retries;
- улучшение кэша;
- structured diagnostics;
- performance tuning;
- metrics;
- экспорт логов;
- better settings UX.

### Result
Система меньше ломается и проще отлаживается.

---

## 23. Команды для MVP

### Информационные
- `Дариус, что у меня сегодня?`
- `Дариус, какие сегодня встречи?`
- `Дариус, какие задачи на сегодня?`
- `Дариус, какая погода?`
- `Дариус, повтори отчёт`

### Исполняющие
- `Дариус, включи рабочий режим`
- `Дариус, включи режим study`
- `Дариус, открой первую задачу`
- `Дариус, открой Notion`
- `Дариус, открой GitHub и почту`

### Управляющие
- `Дариус, стоп`
- `Дариус, замолчи`
- `Дариус, выключи голос`
- `Дариус, открой настройки`

---

## 24. Расширения после MVP

### Полезные
- Gmail summary;
- unread important emails;
- интеграция с Telegram;
- интеграция с Slack;
- режим «через 30 минут интервью»;
- smart suggestions based on context.

### Более advanced
- execution queue with priorities;
- plugin API;
- semantic command parsing;
- multi-step task flows;
- per-profile morning scripts;
- локальный knowledge store.

---

## 25. Риски

### 25.1. Голос сломает UX
Если wake word и voice session сделать криво, пользователь выключит функцию через день.

### 25.2. Плохой startup experience
Если при старте открывается 10 окон и всё виснет — это мёртвый продукт.

### 25.3. Provider hell
Внешние API могут тормозить, менять форматы и периодически падать.

### 25.4. Too much magic
Если ассистент начнёт выполнять сомнительные действия без явного запроса — доверие умрёт.

### 25.5. Monolith-from-hell
Если смешать UI, voice, provider logic и execution engine в одну кашу, проект станет нерасширяемым.

---

## 26. Что обязательно держать простым

Не надо усложнять в MVP:
- intent parsing;
- wake word UX;
- UI-анимации;
- количество интеграций;
- количество профилей;
- количество action types.

Сначала нужно сделать 3 вещи надёжно:
1. собрать briefing;
2. запустить профиль;
3. принять и выполнить базовую голосовую команду.

---

## 27. Тестовая стратегия

### Unit tests
Покрыть:
- config validation;
- command normalization;
- intent parsing;
- profile execution rules;
- briefing generation;
- cache policies.

### Integration tests
Покрыть:
- provider adapters;
- aggregator;
- execution engine;
- startup flow;
- persistence.

### End-to-end
Покрыть:
- старт приложения;
- генерацию briefing;
- запуск профиля из UI;
- voice session happy path.

---

## 28. Acceptance criteria для MVP

MVP считается готовым, если:
- приложение запускается локально на Windows;
- при ручном запуске формирует briefing из реальных данных;
- умеет запускать хотя бы 2 профиля;
- умеет открывать URL, запускать приложения и выполнять команды;
- при старте ПК запускается автоматически;
- поддерживает wake word `Дариус`;
- распознаёт минимум 5–8 команд;
- отвечает текстом и/или голосом;
- не падает целиком, если недоступен один внешний provider;
- пишет понятные логи;
- имеет README и понятную структуру проекта.

---

## 29. Как это можно описать в README

Кратко:

> Darius is a local-first desktop orchestration assistant for Windows. It aggregates tasks, meetings, weather, and local context into a morning briefing, supports profile-based workflow automation, and executes commands through text, UI, and voice interactions triggered by the wake word “Дариус”.

---

## 30. Как это можно продать в резюме

- Built a local-first desktop orchestration assistant that aggregates tasks, meetings, weather, and system context into a startup daily briefing.
- Designed a provider-based architecture for external integrations and a config-driven profile engine for workflow automation.
- Implemented a command routing and action execution pipeline with local persistence, caching, failure isolation, and startup-triggered workflows.
- Added wake-word voice interaction, speech recognition integration, and profile-based environment bootstrapping for daily productivity flows.

---

## 31. Что отдавать AI-агенту в работу сначала

### Первый пакет задач
1. Создать каркас проекта на Node.js + TypeScript.
2. Настроить конфиги, env loader, логгер и SQLite.
3. Создать базовые доменные сущности и контракты.
4. Реализовать `NotionProvider`, `CalendarProvider`, `WeatherProvider`.
5. Реализовать `ContextAggregator` и `BriefingGenerator`.
6. Сделать CLI-команду `darius briefing`.
7. Написать unit tests для генерации briefing.

### Второй пакет задач
1. Реализовать `ProfileEngine`.
2. Реализовать `ActionExecutor` с базовыми action types.
3. Добавить persistence для history.
4. Сделать `darius profile run <id>`.
5. Добавить примеры YAML-профилей.

### Третий пакет задач
1. Реализовать startup manager.
2. Реализовать wake word flow.
3. Реализовать `SpeechRecognitionAdapter`.
4. Реализовать базовый `CommandRouter`.
5. Реализовать voice session state machine.

### Четвёртый пакет задач
1. Реализовать TTS adapter.
2. Добавить desktop UI/tray.
3. Добавить настройки голоса.
4. Улучшить диагностику и деградацию.

---

## 32. Указания для AI-агента

### Общие правила
- Не смешивать UI и core logic.
- Не делать хардкод вызовов внешних API внутри домена.
- Все интеграции оформлять через adapter/provider слой.
- Все конфиги валидировать схемами.
- Все ошибки логировать структурированно.
- Писать модули маленькими и расширяемыми.
- Избегать premature overengineering, но не превращать код в скриптовый хаос.

### Код-стиль и инженерные правила
- TypeScript strict mode.
- Dependency inversion для внешних интеграций.
- Чёткие интерфейсы.
- Unit tests на core logic.
- Понятные README и example configs.

---

## 33. Открытые решения, которые можно поменять позже

Эти решения пока не нужно цементировать навсегда:
- Electron vs Tauri;
- SQLite ORM vs raw access;
- TTS provider;
- Weather provider;
- rule-based intents vs hybrid LLM parsing;
- tray-first UX vs window-first UX;
- push-to-talk vs always-listening.

---

## 34. Минимальный итог

Darius в первой реалистичной версии — это не «Тони Старк у тебя дома», а:

- локальный ассистент;
- утренний briefing engine;
- profile launcher;
- command router;
- voice-enabled orchestration tool.

Именно в таком виде проект реалистично собрать, расширять и красиво показать как сильный инженерный продукт.

---

## 35. Backlog — будущие фичи

### 35.1 Live Transcription Overlay
Плавающее окно поверх всех приложений, показывающее текст в реальном времени по мере речи (partial → final transcript). Как в EasyDic: WebSocket streaming STT (`scribe_v2_realtime`) отправляет partial_transcript события, overlay показывает текст с анимацией появления. Модули `stt-streaming.ts` и `audio-stream.ts` уже подготовлены — нужно подключить к voice session и создать overlay окно с текстом.
