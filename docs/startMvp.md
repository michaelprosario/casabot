# CasaBot MVP — Technical Spec (`startMvp.md`)

| | |
|---|---|
| **Status** | v0.2: MVP implemented (see §13 for differences from the original draft) |
| **Date** | 2026-12-20 |
| **Scope** | MVP: conversational home assistant (Deep Agent) + household todo list + today's weather, with an Angular UI |
| **Governing docs** | `agents.md` (architecture rules, tech stack, standards) |

---

## 1. Goals and non-goals

### 1.1 MVP goals

| # | Capability | Acceptance criteria |
|---|---|---|
| G1 | **Helpful conversation** | The user can chat with CasaBot in the browser. Replies stream into the chat. The conversation survives a page reload because it is kept as the same thread. |
| G2 | **Agent adds todo items** | "Remind me to buy milk" makes the agent call `add_household_todo`. The item is saved in MongoDB and shows up in the todo panel without a manual refresh. |
| G3 | **Today's weather** | "Do I need an umbrella today?" makes the agent call `get_weather_today`. It answers from real forecast data (Open-Meteo), for the place the user names or the configured home location. |
| G4 | **Todo UX** | The UI can **list**, **add**, **open** (view details and toggle done/open) and **delete** todo items without using chat. |
| G5 | **Clean architecture** | The backend follows `agents.md`: Core / Infra / Web layers, commands and queries as inputs, `AppResult` as output, unit tests on Core. |
| G6 | **Runs locally with one command** | `docker compose up` starts MongoDB and **one app container**. The Python backend serves the built Angular UI at http://localhost:2024/app/ alongside the APIs. |

### 1.2 Non-goals (MVP)

- No multi-user accounts or authentication. There is one household with the fixed id `default`. See §9 for how the design leaves room for this.
- No calendars, smart-home devices, shopping lists or notifications.
- No production hosting. §8 describes the path to it.
- No token-level streaming. We stream whole-state updates (`values`) first; token streaming is a small follow-up (§6.6).

---

## 2. Key decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | Build the agent with **`deepagents.create_deep_agent`** (Python). | It is LangChain's recommended default harness. It runs on LangGraph, so we get the standard Agent Server API, checkpoints and streaming for free. |
| D2 | Expose the agent through the **LangGraph Agent Server API** (`/threads`, `/threads/{id}/runs/stream`, `/threads/{id}/state`, …). | These are the common LangGraph API patterns, and an official client SDK exists for them. The frontend never depends on how the agent is built. |
| D3 | Serve the **Todo REST API as Agent Server custom routes** (`http.app` in `langgraph.json`, a FastAPI app). | One backend process and one origin. The agent tools and the REST endpoints call the **same Core service**, so business rules live in one place. |
| D4 | Build the Angular chat on **`@langchain/langgraph-sdk` `Client` (`client.runs.stream`)**, wrapped in a signals-based service. | `@langchain/angular` is **no longer maintained**. The Agent Server changelog (Dec 2026) tells Angular apps to move to `client.runs.stream` from `@langchain/langgraph-sdk`. |
| D5 | Store **household todos in MongoDB**, behind a Core `TodoRepository` interface. | Required stack. The repository keeps Core independent of the database driver. |
| D6 | Get weather from **Open-Meteo** (geocoding + forecast), behind a Core `WeatherProvider` interface. | It is free and needs no API key, which suits the MVP. The provider can be swapped later. |
| D7 | For the **MVP runtime, run the agent with `langgraph dev`** (in-memory Agent Server) inside Docker. | It needs no license and no Postgres/Redis. Chat threads are dev-grade persistence, which is fine for the MVP. Todos, the real business data, are in MongoDB from day one. §8 covers the production path. |
| D8 | Name the todo tool **`add_household_todo`**, not `add_todo` or `write_todos`. | Deep Agents ships a built-in **`write_todos` planning tool** for the agent's own task plan. A distinct name and clear prompt wording keep the agent from mixing up "my plan" with "the family's todo list". |
| D9 | Use **Google Gemini** through `langchain-google-genai`. The default is **`google_genai:gemini-4-hydrogen`**, set by the `CASABOT_MODEL` env var. | Gemini is the chosen provider. `gemini-4-hydrogen` is on the Deep Agents suggested-models list. `google_genai:gemini-3.6-flash` is a cheaper, faster option that scores well on tool use in the Deep Agents evals. The model is built in one factory (§5.5), so switching provider means changing config, not code. |
| D10 | **The Python backend serves the built Angular UI** as static files under **`/app/`**. A script builds Angular and copies the output into `backend/static/app/`. | One deployable, one origin, no CORS and no separate web server. The UI lives under `/app/` rather than `/` because Agent Server custom routes **take priority over built-in routes**: a catch-all SPA fallback at `/` would shadow `/threads`, `/runs`, etc. |

---

## 3. Architecture

### 3.1 System view

```mermaid
graph LR
  subgraph Browser
    UI["Angular app<br/>(signals, standalone)"]
  end
  subgraph "app container (Agent Server, Python)"
    NG["Static UI<br/>/app/* (Angular build)"]
    LG["LangGraph API<br/>/threads /runs /assistants"]
    REST["Custom routes<br/>/todos (FastAPI)"]
    AG["Deep Agent<br/>(create_deep_agent)"]
    CORE["Core services<br/>TodoService, WeatherService"]
    INFRA["Infra<br/>MongoTodoRepository<br/>OpenMeteoWeatherProvider"]
  end
  DB[("MongoDB")]
  OM["Open-Meteo API"]
  LLM["LLM provider"]

  UI -- "GET /app/*" --> NG
  UI -- "HTTP + SSE /threads, /runs" --> LG
  UI -- "HTTP /todos" --> REST
  LG --> AG
  AG -- tools --> CORE
  REST --> CORE
  CORE -- interfaces --> INFRA
  INFRA --> DB
  INFRA --> OM
  AG --> LLM
```

### 3.2 Clean-architecture layers (backend)

Dependencies point **inward only**: Web → Infra → Core.

| Layer | Folder | Contains | May depend on |
|---|---|---|---|
| **Core** | `backend/src/casabot/core/` | Entities (`Todo`), value objects, commands/queries, `AppResult`, service interfaces (`TodoRepository`, `WeatherProvider`, `Clock`), use-case services (`TodoService`, `WeatherService`) | Python stdlib, `pydantic` (allowed as a lightweight validation library), **no** LangChain, Mongo or HTTP clients |
| **Infra** | `backend/src/casabot/infra/` | `MongoTodoRepository` (PyMongo async), `OpenMeteoWeatherProvider` (`httpx`), settings, the composition root | Core, external libraries |
| **Web** | `backend/src/casabot/web/` | The Deep Agent graph and its LangChain tools (thin adapters over Core), FastAPI `/todos` routes, DTO mapping, static UI hosting (`/app/`) | Core, Infra (only through the composition root) |

> The agent itself is a **Web/UI concern**. It is an alternative "front door" to the same use cases the REST API exposes. Tools translate LLM tool calls into Core commands/queries and turn `AppResult` back into text for the model. Tools contain no business logic.

---

## 4. Repository layout

```
casabot/
├── agents.md
├── startMvp.md                 ← this spec
├── README.md
├── docker-compose.yml
├── Dockerfile                  ← multi-stage: Angular build → Python image with static files
├── .dockerignore
├── .env.example
├── scripts/
│   ├── build-ui.sh             ← ng build + copy into backend/static/app (bash)
│   └── build-ui.ps1            ← same, for Windows
├── backend/
│   ├── pyproject.toml          ← uv project
│   ├── uv.lock
│   ├── langgraph.json
│   ├── static/                 ← GENERATED by scripts/build-ui.sh (git-ignored)
│   │   └── app/                ← index.html, main-*.js, styles-*.css, assets…
│   ├── src/casabot/
│   │   ├── core/
│   │   │   ├── results.py      ← AppResult, ValidationError
│   │   │   ├── todos/
│   │   │   │   ├── entities.py ← Todo, TodoStatus
│   │   │   │   ├── commands.py ← AddTodo, UpdateTodoStatus, DeleteTodo
│   │   │   │   ├── queries.py  ← ListTodos, GetTodo
│   │   │   │   ├── ports.py    ← TodoRepository (Protocol)
│   │   │   │   └── service.py  ← TodoService
│   │   │   ├── weather/
│   │   │   │   ├── entities.py ← DailyWeather
│   │   │   │   ├── queries.py  ← GetTodaysWeather
│   │   │   │   ├── ports.py    ← WeatherProvider (Protocol)
│   │   │   │   └── service.py  ← WeatherService
│   │   │   └── common/ports.py ← Clock
│   │   ├── infra/
│   │   │   ├── settings.py     ← pydantic-settings
│   │   │   ├── mongo_todo_repository.py
│   │   │   ├── open_meteo_weather_provider.py
│   │   │   ├── llm.py          ← Gemini chat-model factory
│   │   │   ├── clock.py        ← SystemClock
│   │   │   └── container.py    ← composition root (builds services once)
│   │   └── web/
│   │       ├── agent/
│   │       │   ├── graph.py    ← `agent = create_deep_agent(...)`
│   │       │   ├── tools.py
│   │       │   └── prompts.py
│   │       └── api/
│   │           ├── app.py      ← FastAPI app mounted via langgraph.json http.app
│   │           ├── http.py     ← AppResult → HTTP/ProblemDto mapping
│   │           ├── todos.py    ← /todos router + DTOs
│   │           └── static_ui.py← /app/* static hosting + SPA fallback
│   ├── scripts/smoke_agent.py  ← end-to-end agent checks against a running server
│   └── tests/
│       ├── core/               ← fast unit tests, fakes for ports, layering check
│       ├── infra/              ← Open-Meteo parsing (respx)
│       ├── web/                ← /todos API + static hosting
│       └── integration/        ← Mongo repository (opt-in: -m integration)
└── frontend/
    ├── angular.json
    ├── package.json
    ├── proxy.conf.mjs          ← dev only: forwards API paths to :2024
    └── src/app/
        ├── app.config.ts
        ├── app.routes.ts
        ├── core/
        │   ├── agent/agent-chat.service.ts
        │   ├── agent/chat-message.model.ts
        │   └── todos/todo.store.ts, todo.model.ts, todo-api.service.ts
        └── features/                ← Angular 2025 style-guide file names
            ├── shell/shell.ts
            ├── chat/chat-panel.ts
            └── todos/todo-list.ts, todo-form.ts, todo-detail.ts
```

---

## 5. Backend

### 5.1 Tooling and dependencies (`uv`)

```bash
cd backend
uv init --package casabot --python 3.13
uv add deepagents langchain langchain-google-genai langgraph \
       pymongo httpx pydantic pydantic-settings fastapi
uv add --dev "langgraph-cli[inmem]" pytest pytest-asyncio ruff mypy
```

> Pin to current stable releases when scaffolding, and record them in `uv.lock`. Check the `create_deep_agent` signature against the installed `deepagents` version (`uv run python -c "import deepagents, inspect; print(inspect.signature(deepagents.create_deep_agent))"`).

### 5.2 Configuration (`.env`)

| Variable | Example | Purpose |
|---|---|---|
| `GOOGLE_API_KEY` | `AIza…` | Gemini API key (Google AI Studio). Read by `langchain-google-genai`. |
| `CASABOT_MODEL` | `google_genai:gemini-4-hydrogen` | `provider:model` string. Use `google_genai:gemini-3.6-flash` for cheaper or faster replies. |
| `CASABOT_THINKING_LEVEL` | `low` | Gemini reasoning effort (`low` \| `medium` \| `high`). Low keeps chat latency down. |
| `CASABOT_TEMPERATURE` | *(unset)* | Optional. Leave unset to use the provider default. |
| `MONGODB_URI` | `mongodb://mongo:27017` | Mongo connection |
| `MONGODB_DB` | `casabot` | Database name |
| `HOME_LOCATION` | `Austin, TX` | Default place for weather questions |
| `WEATHER_UNITS` | `fahrenheit` \| `celsius` | Temperature units |
| `LANGSMITH_API_KEY` | *(optional)* | Tracing |
| `LANGSMITH_TRACING` | `true` *(optional)* | Turns tracing on |
| `STATIC_UI_DIR` | `/app/backend/static/app` *(optional)* | Where the built Angular files are. Defaults to `backend/static/app`. If the folder is missing, the backend logs a warning and skips UI hosting, so API-only dev still works. |

### 5.3 Core — domain, contracts, results

**`core/results.py`**

```python
from dataclasses import dataclass, field
from typing import Generic, TypeVar

T = TypeVar("T")

@dataclass(frozen=True)
class ValidationError:
    field: str
    message: str

@dataclass(frozen=True)
class AppResult(Generic[T]):
    success: bool
    value: T | None = None
    message: str = ""
    errors: list[ValidationError] = field(default_factory=list)
    not_found: bool = False

    @staticmethod
    def ok(value: T, message: str = "") -> "AppResult[T]":
        return AppResult(True, value, message)

    @staticmethod
    def invalid(errors: list[ValidationError], message: str = "Validation failed") -> "AppResult[T]":
        return AppResult(False, None, message, errors)

    @staticmethod
    def missing(message: str) -> "AppResult[T]":
        return AppResult(False, None, message, not_found=True)

    @staticmethod
    def fail(message: str) -> "AppResult[T]":
        return AppResult(False, None, message)
```

**`core/todos/entities.py`**

```python
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum

class TodoStatus(StrEnum):
    OPEN = "open"
    DONE = "done"

class TodoSource(StrEnum):
    UI = "ui"
    AGENT = "agent"

@dataclass
class Todo:
    id: str
    household_id: str
    title: str
    notes: str | None
    due_date: date | None
    status: TodoStatus
    source: TodoSource
    created_at: datetime
    updated_at: datetime
```

**Commands and queries** (`commands.py`, `queries.py`). Every service method takes exactly one of these.

```python
@dataclass(frozen=True)
class AddTodo:
    household_id: str
    title: str
    notes: str | None = None
    due_date: date | None = None
    source: TodoSource = TodoSource.UI

@dataclass(frozen=True)
class UpdateTodoStatus:
    household_id: str
    todo_id: str
    status: TodoStatus

@dataclass(frozen=True)
class DeleteTodo:
    household_id: str
    todo_id: str

@dataclass(frozen=True)
class ListTodos:
    household_id: str
    status: TodoStatus | None = None   # None = all

@dataclass(frozen=True)
class GetTodo:
    household_id: str
    todo_id: str
```

**Ports** (`ports.py`). Core defines them; Infra implements them.

```python
class TodoRepository(Protocol):
    async def add(self, todo: Todo) -> Todo: ...
    async def get(self, household_id: str, todo_id: str) -> Todo | None: ...
    async def list(self, household_id: str, status: TodoStatus | None) -> list[Todo]: ...
    async def update(self, todo: Todo) -> Todo: ...
    async def delete(self, household_id: str, todo_id: str) -> bool: ...

class WeatherProvider(Protocol):
    async def get_daily(self, location: str, day: date, units: str) -> DailyWeather | None: ...

class Clock(Protocol):
    def now(self) -> datetime: ...
```

**`core/todos/service.py`** (the rules live here)

```python
class TodoService:
    MAX_TITLE = 200

    def __init__(self, repo: TodoRepository, clock: Clock, ids: Callable[[], str]):
        self._repo, self._clock, self._ids = repo, clock, ids

    async def add(self, cmd: AddTodo) -> AppResult[Todo]:
        errors = []
        title = (cmd.title or "").strip()
        if not title:
            errors.append(ValidationError("title", "Title is required."))
        elif len(title) > self.MAX_TITLE:
            errors.append(ValidationError("title", f"Title must be ≤ {self.MAX_TITLE} characters."))
        if cmd.due_date and cmd.due_date < self._clock.now().date():
            errors.append(ValidationError("due_date", "Due date cannot be in the past."))
        if errors:
            return AppResult.invalid(errors)

        now = self._clock.now()
        todo = Todo(self._ids(), cmd.household_id, title, cmd.notes, cmd.due_date,
                    TodoStatus.OPEN, cmd.source, now, now)
        return AppResult.ok(await self._repo.add(todo), f"Added “{title}”.")

    async def list(self, q: ListTodos) -> AppResult[list[Todo]]: ...
    async def get(self, q: GetTodo) -> AppResult[Todo]: ...          # missing() when absent
    async def set_status(self, cmd: UpdateTodoStatus) -> AppResult[Todo]: ...
    async def delete(self, cmd: DeleteTodo) -> AppResult[bool]: ...   # missing() when absent
```

**`core/weather/service.py`**

```python
@dataclass(frozen=True)
class GetTodaysWeather:
    location: str | None   # None → configured home location

class WeatherService:
    def __init__(self, provider: WeatherProvider, clock: Clock, home_location: str, units: str): ...

    async def today(self, q: GetTodaysWeather) -> AppResult[DailyWeather]:
        location = (q.location or self._home).strip()
        if not location:
            return AppResult.invalid([ValidationError("location", "No location given and no HOME_LOCATION configured.")])
        weather = await self._provider.get_daily(location, self._clock.now().date(), self._units)
        if weather is None:
            return AppResult.missing(f"Couldn't find weather for “{location}”.")
        return AppResult.ok(weather)
```

`DailyWeather` fields: `location_name, date, summary, temp_now, temp_high, temp_low, precip_probability_max, wind_max, units`.

### 5.4 Infra

**MongoDB: `todos` collection**

```json
{
  "_id": "01JF…",                 // string id (ULID/uuid4), not ObjectId, so the API never sees Mongo types
  "household_id": "default",
  "title": "Buy milk",
  "notes": null,
  "due_date": "2026-12-21",       // ISO date string or null
  "status": "open",
  "source": "agent",
  "created_at": ISODate(...),
  "updated_at": ISODate(...)
}
```

Index: `{ household_id: 1, status: 1, created_at: -1 }`. Create it on startup (idempotent).

`MongoTodoRepository` uses **`pymongo.AsyncMongoClient`** (PyMongo's native async API; Motor is deprecated). It maps documents to and from `Todo` and never leaks driver types into Core.

**`OpenMeteoWeatherProvider`** (`httpx.AsyncClient`, 5 s timeout):

1. Geocode: `GET https://geocoding-api.open-meteo.com/v1/search?name={location}&count=1`. If there are no results, return `None`.
2. Forecast: `GET https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&forecast_days=1&temperature_unit={units}`
3. Map the WMO `weather_code` to a short summary ("Light rain", "Clear sky", …).

Network and HTTP errors are caught and returned as `AppResult.fail(...)` by `WeatherService`. Tools never raise to the model.

**`infra/container.py`** is the composition root. It builds `Settings`, the Gemini chat model (`build_chat_model`), the Mongo client, the repositories, providers and services **once per process**. Both the agent graph and the FastAPI app import `get_container()`.

### 5.5 Web: the Deep Agent

**`web/agent/prompts.py`**

```python
SYSTEM_PROMPT = """You are CasaBot, a warm, concise assistant for everyday home life.

You can:
- Chat helpfully about household topics (cooking, cleaning, planning, reminders).
- Manage the FAMILY'S HOUSEHOLD TODO LIST with `add_household_todo` and `list_household_todos`.
- Report TODAY'S weather with `get_weather_today`.

Rules:
- When the user asks to remember, remind, or add a task/chore/errand, call `add_household_todo`.
  Split multiple tasks into separate calls. Confirm what you added in one short sentence.
- `write_todos` is only for planning YOUR OWN multi-step work; never use it for the family's list.
- For weather, call `get_weather_today`. If no place is mentioned, omit `location` to use the home location.
  Answer the actual question (umbrella? jacket?) and keep numbers brief.
- Never invent todo items or weather data. If a tool reports a problem, say so plainly.
- Today's date is provided by the tools; do not assume it.
"""
```

**`web/agent/tools.py`** (thin adapters; one household for the MVP)

```python
from datetime import date
from langchain.tools import tool
from casabot.core.todos.commands import AddTodo
from casabot.core.todos.queries import ListTodos
from casabot.core.todos.entities import TodoSource, TodoStatus
from casabot.core.weather.service import GetTodaysWeather
from casabot.infra.container import get_container

HOUSEHOLD_ID = "default"   # §9: becomes runtime context once auth exists

def _errors(result) -> str:
    details = "; ".join(f"{e.field}: {e.message}" for e in result.errors)
    return f"ERROR: {result.message}" + (f" ({details})" if details else "")

@tool
async def add_household_todo(title: str, notes: str | None = None, due_date: str | None = None) -> str:
    """Add ONE item to the family's household todo list.
    Use when the user asks to remember, remind, or add a task, chore, or errand.
    due_date: optional ISO date (YYYY-MM-DD)."""
    try:
        parsed = date.fromisoformat(due_date) if due_date else None
    except ValueError:
        return "ERROR: due_date must be YYYY-MM-DD."
    result = await get_container().todo_service.add(
        AddTodo(HOUSEHOLD_ID, title, notes, parsed, TodoSource.AGENT))
    return result.message if result.success else _errors(result)

@tool
async def list_household_todos(include_done: bool = False) -> str:
    """List items on the family's household todo list. Open items only unless include_done is true."""
    result = await get_container().todo_service.list(
        ListTodos(HOUSEHOLD_ID, None if include_done else TodoStatus.OPEN))
    if not result.success:
        return _errors(result)
    if not result.value:
        return "The household todo list is empty."
    return "\n".join(f"- [{t.status}] {t.title}" + (f" (due {t.due_date})" if t.due_date else "")
                     for t in result.value)

@tool
async def get_weather_today(location: str | None = None) -> str:
    """Get TODAY's weather forecast. Omit location to use the home location."""
    result = await get_container().weather_service.today(GetTodaysWeather(location))
    if not result.success:
        return _errors(result)
    w = result.value
    return (f"{w.location_name}, {w.date}: {w.summary}. Now {w.temp_now}°, high {w.temp_high}°, "
            f"low {w.temp_low}°, rain chance {w.precip_probability_max}%, wind up to {w.wind_max}.")
```

**`infra/llm.py`** (the Gemini model factory; Infra owns provider setup)

```python
from langchain.chat_models import init_chat_model
from langchain_core.language_models import BaseChatModel
from casabot.infra.settings import Settings

def build_chat_model(settings: Settings) -> BaseChatModel:
    """Build the agent's chat model. Default: Gemini via langchain-google-genai.

    `init_chat_model` picks the integration from the `provider:` prefix, so
    "google_genai:gemini-4-hydrogen" → ChatGoogleGenerativeAI(model="gemini-4-hydrogen").
    GOOGLE_API_KEY is read from the environment.
    """
    kwargs: dict = {}
    if settings.casabot_model.startswith("google_genai:"):
        kwargs["thinking_level"] = settings.casabot_thinking_level   # "low" | "medium" | "high"
    if settings.casabot_temperature is not None:
        kwargs["temperature"] = settings.casabot_temperature
    return init_chat_model(settings.casabot_model, **kwargs)
```

Gemini notes:
- At startup, fail fast with a clear message if `CASABOT_MODEL` is `google_genai:*` and `GOOGLE_API_KEY` is missing (check it in `Settings`).
- Gemini can return `content` as a list of parts. The frontend mapper joins the `text` blocks (§6.4), and the tools return plain strings.
- Keep tool signatures simple: flat `str` / `bool` / optional args, no unions of objects. This avoids Gemini function-schema rejections. The tools in this spec already follow that.
- Vertex AI is a later option: set `GOOGLE_GENAI_USE_VERTEXAI=true` with project/location credentials instead of an API key. No code change.

**`web/agent/graph.py`**

```python
from deepagents import create_deep_agent
from casabot.infra.container import get_container
from .prompts import SYSTEM_PROMPT
from .tools import add_household_todo, list_household_todos, get_weather_today

agent = create_deep_agent(
    model=get_container().chat_model,                  # Gemini, built by infra/llm.py
    tools=[add_household_todo, list_household_todos, get_weather_today],
    system_prompt=SYSTEM_PROMPT,
    name="casabot",
)
# No checkpointer/store here: the Agent Server provides persistence.
```

Notes:
- The Deep Agents harness also adds planning (`write_todos`), a virtual filesystem (`StateBackend`, thread-scoped) and subagent tools. We keep the defaults for the MVP. If traces show the model getting distracted by them, trim the harness through middleware/config in a later iteration.
- We don't add human-in-the-loop for the MVP, because adding a todo is cheap and reversible. If we later add destructive tools such as deleting from chat, use `interrupt_on={"delete_household_todo": True}` and surface the interrupt in the UI.

**`langgraph.json`**

```json
{
  "dependencies": ["."],
  "graphs": { "casabot": "./src/casabot/web/agent/graph.py:agent" },
  "env": "../.env",
  "python_version": "3.13",
  "http": {
    "app": "./src/casabot/web/api/app.py:app",
    "cors": {
      "allow_origins": ["http://localhost:4200"],
      "allow_methods": ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      "allow_headers": ["*"]
    }
  }
}
```

The assistant id the frontend uses is the graph name: **`casabot`**. The CORS entry exists only for `ng serve` on `:4200`. The built UI is served by the backend itself, so its calls are same-origin.

### 5.6 Web: Todo REST API (custom routes)

These are mounted into the same Agent Server through `http.app`. Paths must not collide with built-in routes (`/threads`, `/runs`, `/assistants`, `/store`, `/ok`, `/info`, `/docs`).

| Method | Path | Body / query | Success | Errors |
|---|---|---|---|---|
| `GET` | `/todos` | `?status=open\|done` (optional) | `200 TodoDto[]` (newest first) | |
| `POST` | `/todos` | `{ title, notes?, dueDate? }` | `201 TodoDto` | `422 ProblemDto` |
| `GET` | `/todos/{id}` | | `200 TodoDto` | `404` |
| `PATCH` | `/todos/{id}` | `{ status: "open"\|"done" }` | `200 TodoDto` | `404`, `422` |
| `DELETE` | `/todos/{id}` | | `204` | `404` |

```ts
// TodoDto (camelCase on the wire)
{ id: string; title: string; notes: string | null; dueDate: string | null;
  status: "open" | "done"; source: "ui" | "agent"; createdAt: string; updatedAt: string }

// ProblemDto (from AppResult failures)
{ message: string; errors: { field: string; message: string }[] }
```

`AppResult` → HTTP mapping is done in one helper: `success` → 2xx, `errors` → 422, `not_found` → 404, anything else → 500 with `message`.

```python
# web/api/todos.py (excerpt)
router = APIRouter(prefix="/todos", tags=["todos"])

@router.post("", status_code=201, response_model=TodoDto)
async def add_todo(body: AddTodoDto, c: Container = Depends(get_container)):
    result = await c.todo_service.add(AddTodo(HOUSEHOLD_ID, body.title, body.notes, body.due_date))
    return to_http(result, TodoDto.from_entity)
```

### 5.7 Web: static UI hosting (`/app/`)

The custom FastAPI app (`http.app`) serves the Angular build from `backend/static/app/`.

| Path | Behaviour |
|---|---|
| `GET /` | `307` redirect to `/app/` |
| `GET /app/<file>` that exists | Serve the file. Hashed bundles (`*-[hash].js/.css`) get `Cache-Control: public, max-age=31536000, immutable` |
| `GET /app/<anything else>` | **SPA fallback**: serve `index.html` with `Cache-Control: no-cache`, so deep links like `/app/todos/123` work on reload |
| Everything else | Untouched: the Agent Server API (`/threads`, `/runs`, `/assistants`, …) and `/todos` |

```python
# web/api/static_ui.py
from pathlib import Path
import logging
from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

log = logging.getLogger(__name__)
UI_PREFIX = "/app"

class SpaStaticFiles(StaticFiles):
    """StaticFiles that falls back to index.html for client-side routes."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            response = None
        if response is None or response.status_code == 404:
            response = FileResponse(Path(self.directory) / "index.html")
            response.headers["Cache-Control"] = "no-cache"
        elif path.endswith((".js", ".css", ".woff2")) and "-" in Path(path).name:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif path in ("", ".", "index.html"):
            response.headers["Cache-Control"] = "no-cache"
        return response

def mount_static_ui(app: FastAPI, ui_dir: Path) -> None:
    if not (ui_dir / "index.html").is_file():
        log.warning("Static UI not found at %s; run scripts/build-ui.sh. Serving APIs only.", ui_dir)
        return

    @app.get("/", include_in_schema=False)
    async def root() -> RedirectResponse:
        return RedirectResponse(f"{UI_PREFIX}/")

    app.mount(UI_PREFIX, SpaStaticFiles(directory=ui_dir, html=True), name="ui")
```

```python
# web/api/app.py
from fastapi import FastAPI
from casabot.infra.container import get_container
from .todos import router as todos_router
from .static_ui import mount_static_ui

app = FastAPI(title="CasaBot custom routes")
app.include_router(todos_router)
mount_static_ui(app, get_container().settings.static_ui_dir)   # register LAST
```

Rules:
- **Never mount anything at `/` or add a catch-all route outside `/app`.** Custom routes shadow the Agent Server's built-in endpoints.
- Angular is built with **`--base-href /app/`**, so the router and asset URLs resolve under the prefix.
- `backend/static/` is a **build artifact**. It is git-ignored and recreated by the build script or the Docker build.
- Tests cover a file hit, a deep-link fallback to `index.html`, the `/` redirect, and the guarantee that `/threads` and `/todos` are **not** answered by the static handler.

### 5.8 Testing

| Level | What | How |
|---|---|---|
| **Core unit** (required) | `TodoService` validation and status changes, `WeatherService` defaulting and error paths | `pytest`, in-memory `FakeTodoRepository`, `FakeWeatherProvider`, `FixedClock`. No network, no Mongo. |
| **Adapter integration** | `MongoTodoRepository` round-trips; Open-Meteo parsing | `pytest -m integration`, Mongo from compose, recorded HTTP fixtures (`respx`) |
| **API** | `/todos` status codes and DTO shape | FastAPI `TestClient` with fakes injected through dependency override |
| **Agent behaviour** | "Remind me to call the plumber" → exactly one `add_household_todo` call, item persisted; "Umbrella today?" → `get_weather_today` call, answer cites rain chance; small talk → no tool calls | Scripted runs against `langgraph dev` using the Python SDK `client.runs.wait(...)`, then assert on thread state and the DB. Track in LangSmith later. |

---

## 6. Frontend ↔ agent interaction pattern

### 6.1 Principles

1. **Speak the standard LangGraph API.** Threads hold conversations, runs execute the agent, and `runs.stream` delivers SSE events. Use the official `@langchain/langgraph-sdk` `Client` and don't hand-roll SSE.
2. **Hide the SDK behind one Angular service** (`AgentChatService`) that exposes **signals**. Components never import the SDK.
3. **The thread id is the conversation.** Persist it (`localStorage`) and rehydrate with `threads.getState` on load.
4. **Server state is the source of truth.** On every `values` event, replace the message list with the server's list instead of appending guesses. Optimistic local echo is allowed for the user's own message only.
5. **Tools that change data signal the rest of the UI.** When a run finishes, the chat service bumps a `runCompleted` signal and the todo store reloads. That's how agent-added todos appear in the panel.
6. **Cancellation.** Pass an `AbortSignal` and `onDisconnect: "cancel"` so closing a tab or pressing *Stop* cancels the server run.
7. **One origin.** In the built app, the UI (`/app/`) and the APIs are served by the same Python process, so API calls are same-origin. During `ng serve`, the dev proxy forwards the API paths to `:2024`, so the code is identical in both modes.

### 6.2 Sequence: send a message

```mermaid
sequenceDiagram
  participant C as ChatPanel
  participant S as AgentChatService (signals)
  participant API as Agent Server
  participant A as Deep Agent
  participant T as TodoStore

  C->>S: send("Remind me to buy milk")
  S->>S: ensureThread() → threads.create() if none, save id
  S->>S: messages.update(+user msg), isStreaming=true
  S->>API: runs.stream(threadId, "casabot", {input, streamMode:["values"]})
  API->>A: run
  A->>A: tool call add_household_todo → TodoService → Mongo
  API-->>S: event: values {messages:[…]} (repeated)
  S->>S: messages.set(map(server messages))
  API-->>S: end of stream
  S->>S: isStreaming=false, runCompleted++
  T->>T: effect(runCompleted) → todos.reload()
```

### 6.3 API calls used

| Purpose | SDK call | HTTP |
|---|---|---|
| Start a conversation | `client.threads.create()` | `POST /threads` |
| Resume after reload | `client.threads.getState(threadId)` | `GET /threads/{id}/state` |
| Send a message and stream | `client.runs.stream(threadId, "casabot", {...})` | `POST /threads/{id}/runs/stream` (SSE) |
| Stop | abort the signal (server cancels because of `onDisconnect: "cancel"`) | |
| New chat | drop the stored id; the next send creates a thread | |

### 6.4 Message mapping

LangGraph message types map to UI roles: `human` → `user`, `ai` with text → `assistant`, `ai` with only `tool_calls` → hidden (shown as a "Using *add_household_todo*…" chip), `tool` → hidden (MVP). `content` may be a string or an array of content blocks. Join the `text` blocks.

### 6.5 `AgentChatService` (draft)

```ts
// core/agent/agent-chat.service.ts
import { Injectable, computed, signal } from '@angular/core';
import { Client, type Message } from '@langchain/langgraph-sdk';
import { environment } from '../../../environments/environment';
import { ChatMessage, toChatMessages } from './chat-message.model';

const THREAD_KEY = 'casabot.threadId';
const ASSISTANT_ID = 'casabot';

@Injectable({ providedIn: 'root' })
export class AgentChatService {
  private readonly client = new Client({ apiUrl: location.origin }); // same origin: served by the backend, or proxied by ng serve
  private abort?: AbortController;

  private readonly _messages = signal<ChatMessage[]>([]);
  private readonly _threadId = signal<string | null>(localStorage.getItem(THREAD_KEY));
  private readonly _isStreaming = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _activeTool = signal<string | null>(null);
  private readonly _runCompleted = signal(0);

  readonly messages = this._messages.asReadonly();
  readonly isStreaming = this._isStreaming.asReadonly();
  readonly error = this._error.asReadonly();
  readonly activeTool = this._activeTool.asReadonly();
  /** Increments after every finished run; other stores react to it. */
  readonly runCompleted = this._runCompleted.asReadonly();
  readonly hasConversation = computed(() => this._messages().length > 0);

  /** Call once from the shell (e.g. in constructor / ngOnInit). */
  async restore(): Promise<void> {
    const id = this._threadId();
    if (!id) return;
    try {
      const state = await this.client.threads.getState<{ messages: Message[] }>(id);
      this._messages.set(toChatMessages(state.values?.messages ?? []));
    } catch {
      this.newConversation(); // thread gone (e.g. dev server restarted)
    }
  }

  async send(text: string): Promise<void> {
    const content = text.trim();
    if (!content || this._isStreaming()) return;

    this._error.set(null);
    this._isStreaming.set(true);
    this._messages.update(m => [...m, { id: crypto.randomUUID(), role: 'user', content }]);
    this.abort = new AbortController();

    try {
      const threadId = await this.ensureThread();
      const stream = this.client.runs.stream(threadId, ASSISTANT_ID, {
        input: { messages: [{ role: 'user', content }] },
        streamMode: ['values'],
        onDisconnect: 'cancel',
        signal: this.abort.signal,
      });

      for await (const chunk of stream) {
        if (chunk.event === 'values') {
          const msgs = (chunk.data as { messages?: Message[] }).messages ?? [];
          this._messages.set(toChatMessages(msgs));
          this._activeTool.set(pendingToolName(msgs));
        } else if (chunk.event === 'error') {
          this._error.set('CasaBot hit a problem. Please try again.');
        }
      }
    } catch (e) {
      if (!this.abort?.signal.aborted) this._error.set('Could not reach CasaBot.');
    } finally {
      this._isStreaming.set(false);
      this._activeTool.set(null);
      this._runCompleted.update(n => n + 1);
    }
  }

  stop(): void { this.abort?.abort(); }

  newConversation(): void {
    this.stop();
    localStorage.removeItem(THREAD_KEY);
    this._threadId.set(null);
    this._messages.set([]);
  }

  private async ensureThread(): Promise<string> {
    const existing = this._threadId();
    if (existing) return existing;
    const thread = await this.client.threads.create();
    localStorage.setItem(THREAD_KEY, thread.thread_id);
    this._threadId.set(thread.thread_id);
    return thread.thread_id;
  }
}

/** Name of a tool the last AI message asked for that has no tool result yet. */
function pendingToolName(msgs: Message[]): string | null {
  const last = msgs.at(-1);
  return last?.type === 'ai' && last.tool_calls?.length ? last.tool_calls[0].name : null;
}
```

> Check the exact `runs.stream` option names (`signal`, `onDisconnect`, `streamMode`) against the installed `@langchain/langgraph-sdk` types when scaffolding.

### 6.6 Follow-up: token streaming

Add `'messages-tuple'` to `streamMode`. `messages` events carry `[messageChunk, metadata]`. Append chunk text to an in-progress assistant bubble keyed by message id, and keep `values` as the reconciling source of truth.

---

## 7. Angular frontend

### 7.1 Stack and conventions

- Current Angular (v21-era), **standalone components**, **zoneless** change detection (`provideZonelessChangeDetection()`), `ChangeDetectionStrategy.OnPush`.
- **Signals everywhere**: `signal`, `computed`, `effect`, `input()`, `output()`, `model()`, and `httpResource` / `resource` for server reads.
- Built-in control flow (`@if`, `@for`, `@switch`), `inject()` instead of constructor injection.
- `HttpClient` with `provideHttpClient(withFetch())`.
- No state library: small signal stores per feature.
- Use the **Angular CLI MCP server** (configured in `.mcp.json`) for best-practice lookups and schematics.

### 7.2 Layout and routes

```
┌───────────────────────────────────────────────┬──────────────────────────┐
│  CasaBot                        [New chat]    │  Household todos  (3)    │
├───────────────────────────────────────────────┤  [ Add a todo…    ][+]   │
│  🧑 Remind me to buy milk and call the vet    │  Filter: (Open) Done All │
│  🤖 Added "Buy milk" and "Call the vet".      │  ☐ Buy milk        🗑    │
│  🧑 Do I need an umbrella today?              │  ☐ Call the vet    🗑    │
│  🤖 ⛅ Using get_weather_today…               │  ☑ Take out trash  🗑    │
│                                               │                          │
├───────────────────────────────────────────────┤                          │
│  [ Ask CasaBot anything…            ] [Send]  │                          │
└───────────────────────────────────────────────┴──────────────────────────┘
```

| Route | Component | Notes |
|---|---|---|
| `''` (served at `/app/`) | `ShellComponent` → `ChatPanelComponent` + `TodoListComponent` | Two columns on desktop, tabs on mobile |
| `'todos/:id'` | `TodoDetailComponent` (lazy) | "Open": shows title, notes, due date, source (UI/agent), created; toggle done; delete; back |

### 7.3 Todo state (`TodoStore`)

```ts
// core/todos/todo.store.ts
@Injectable({ providedIn: 'root' })
export class TodoStore {
  private readonly api = inject(TodoApiService);
  private readonly chat = inject(AgentChatService);

  readonly filter = signal<'open' | 'done' | 'all'>('open');

  readonly todos = httpResource<Todo[]>(() => {
    const f = this.filter();
    return f === 'all' ? '/todos' : `/todos?status=${f}`;
  }, { defaultValue: [] });

  readonly openCount = computed(() => this.todos.value().filter(t => t.status === 'open').length);
  readonly mutationError = signal<string | null>(null);

  constructor() {
    // Agent may have added todos → refresh after every chat run.
    effect(() => { if (this.chat.runCompleted() > 0) this.todos.reload(); });
  }

  async add(title: string): Promise<boolean> {
    return this.mutate(() => this.api.add({ title }));
  }
  async toggle(todo: Todo) {
    return this.mutate(() => this.api.setStatus(todo.id, todo.status === 'open' ? 'done' : 'open'));
  }
  async remove(id: string) {
    return this.mutate(() => this.api.delete(id));
  }

  private async mutate(op: () => Promise<unknown>): Promise<boolean> {
    this.mutationError.set(null);
    try { await op(); this.todos.reload(); return true; }
    catch (e) { this.mutationError.set(problemMessage(e)); return false; } // maps 422 ProblemDto
  }
}
```

`TodoApiService` wraps `HttpClient` with `firstValueFrom(...)` for `POST/PATCH/DELETE` and `GET /todos/:id` (detail page uses `httpResource(() => `/todos/${id()}`)` with `id = input.required<string>()` from route binding via `withComponentInputBinding()`).

### 7.4 Components

| Component | Inputs / outputs | Behaviour |
|---|---|---|
| `ChatPanelComponent` | — (injects `AgentChatService`) | Renders `messages()` with `@for (m of messages(); track m.id)`. Shows a tool chip while `activeTool()` is set. Auto-scrolls on new messages (`effect`). Send on Enter, Shift+Enter for a newline. *Stop* while streaming. *New chat*. Error banner. |
| `TodoListComponent` | — (injects `TodoStore`) | Filter chips bound to `filter`. `@for` list with a checkbox (toggle), title link (`routerLink` → detail) and delete button (with confirm). Shows loading, empty and error states from the `httpResource` status. |
| `TodoFormComponent` | `output<string>() submitted` | One title input (signal-backed `model()`), disabled when empty. Shows field errors from `mutationError`. |
| `TodoDetailComponent` | `id = input.required<string>()` | Detail card, toggle, delete → navigate back. 404 → "This item no longer exists". |

Accessibility: semantic `<form>`, `<ul>` and `<button>` elements, `aria-live="polite"` on the message list, visible focus, and labels on icon buttons.

### 7.5 Base href, dev proxy and npm scripts

All API URLs are **root-relative** (`/todos`, `/threads/...`), and the SDK uses `location.origin`. That means the same bundle works when served by the backend at `/app/` and under `ng serve`.

`angular.json`: set `"baseHref": "/app/"` in the `production` configuration. In `development`, keep `/` so `ng serve` stays simple.

```js
// frontend/proxy.conf.mjs: dev only, forwards API paths to the backend.
// /todos is also a page, so requests for HTML go to the Angular app instead.
const target = 'http://localhost:2024';

export default {
  '/threads': { target, secure: false },
  '/runs': { target, secure: false },
  '/assistants': { target, secure: false },
  '/todos': {
    target,
    secure: false,
    // /todos is both an API path and a page: let page loads through to the Angular app.
    bypass: (req) => (req.headers.accept?.includes('text/html') ? '/index.html' : undefined),
  },
};
```

```jsonc
// frontend/package.json (scripts)
{
  "start": "ng serve --proxy-config proxy.conf.mjs",
  "build": "ng build --configuration production",
  "build:backend": "bash ../scripts/build-ui.sh",
  "test": "ng test"
}
```

### 7.6 Build script: Angular → Python backend

**`scripts/build-ui.sh`** builds the UI and copies the static files into the backend. It is idempotent and safe to rerun.

```bash
#!/usr/bin/env bash
# Build the Angular UI and copy it into backend/static/app for the Python backend to serve.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND="$ROOT/frontend"
TARGET="$ROOT/backend/static/app"
PROJECT="${UI_PROJECT:-frontend}"          # Angular project name in angular.json

echo "▶ Installing frontend dependencies"
( cd "$FRONTEND" && npm ci )

echo "▶ Building Angular (production, base-href /app/)"
( cd "$FRONTEND" && npx ng build --configuration production --base-href /app/ )

DIST="$FRONTEND/dist/$PROJECT/browser"      # Angular application builder output
[[ -f "$DIST/index.html" ]] || { echo "✖ Build output not found at $DIST" >&2; exit 1; }

echo "▶ Copying $DIST → $TARGET"
rm -rf "$TARGET"
mkdir -p "$TARGET"
cp -R "$DIST/." "$TARGET/"

echo "✔ UI ready. Run the backend and open http://localhost:2024/app/"
```

- **`scripts/build-ui.ps1`** does the same for Windows (`npm ci`, `ng build`, `Remove-Item`, `Copy-Item -Recurse`).
- Options: `SKIP_INSTALL=1` skips `npm ci` for fast local rebuilds. `UI_PROJECT` overrides the Angular project name.
- Add `backend/static/` and `frontend/dist/` to `.gitignore`.
- Day to day, use `ng serve` (hot reload, proxy to `:2024`). Run `build-ui.sh` to try the integrated, production-like setup locally.

---

## 8. Runtime, containers and the path to production

### 8.1 Local (no Docker)

**A. Frontend dev loop (hot reload):**

```bash
docker run -p 27017:27017 mongo:8                     # terminal 1: Mongo
cd backend && uv run langgraph dev --port 2024        # terminal 2: agent + /todos
cd frontend && npm start                              # terminal 3: http://localhost:4200
```

**B. Integrated, production-like (the backend serves the UI):**

```bash
./scripts/build-ui.sh                                 # ng build → backend/static/app
cd backend && uv run langgraph dev --port 2024 --no-browser
# open http://localhost:2024/app/
```

### 8.2 `Dockerfile` (repo root, multi-stage)

The Docker build does what `build-ui.sh` does, so the image always contains a fresh UI.

```dockerfile
# ---- Stage 1: build Angular ----
FROM node:22-alpine AS ui
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build --configuration production --base-href /app/

# ---- Stage 2: Python backend + static UI ----
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-install-project
COPY backend/ ./
RUN uv sync --frozen
COPY --from=ui /src/frontend/dist/frontend/browser/ ./static/app/
ENV STATIC_UI_DIR=/app/backend/static/app
EXPOSE 2024
CMD ["uv", "run", "langgraph", "dev", "--host", "0.0.0.0", "--port", "2024", "--no-browser"]
```

`.dockerignore`: `**/node_modules`, `frontend/dist`, `backend/.venv`, `backend/static`, `.env`, `.git`.

### 8.3 `docker-compose.yml` (MVP)

```yaml
services:
  mongo:
    image: mongo:8
    ports: ["27017:27017"]
    volumes: [mongo-data:/data/db]
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--eval", "db.adminCommand('ping').ok"]
      interval: 5s
      retries: 10

  app:
    build: .                   # root Dockerfile: Angular build + Python backend
    env_file: .env
    environment:
      MONGODB_URI: mongodb://mongo:27017
    ports: ["2024:2024"]       # UI at http://localhost:2024/app/
    depends_on:
      mongo: { condition: service_healthy }

volumes:
  mongo-data:
```

No separate web server is needed. If a reverse proxy is added in front later, it must set `proxy_buffering off` for the SSE stream endpoints.

### 8.4 Production path (post-MVP, no frontend changes)

`langgraph dev` is an in-memory development server. To harden it, move the same graph and `langgraph.json` to a **standalone Agent Server** image (`langgraph build`):

- It requires **PostgreSQL + Redis** (server metadata, queue, streaming) and a **LangSmith license key** (`LANGGRAPH_CLOUD_LICENSE_KEY`).
- Checkpoints can live in **MongoDB** with `LS_DEFAULT_CHECKPOINTER_BACKEND=mongo` + `LS_MONGODB_URI` (Mongo must run as a replica set).
- Or deploy to LangSmith Cloud with `langgraph deploy`.

Because the frontend only speaks the Agent Server API plus `/todos`, and the static UI rides along in the same image through `http.app`, any of these is a backend/infra change only. This is open decision **Q1** below.

---

## 9. Security and future-proofing notes

- **Secrets** live only in `.env` (git-ignored) and container env. Commit `.env.example` with placeholders.
- **Household scoping.** Every command and query already carries `household_id`. When auth arrives, add Agent Server custom auth (`auth` in `langgraph.json`). The tools read the household from the run's runtime context or user identity instead of the `HOUSEHOLD_ID` constant. REST routes read it from the same identity.
- **Enforce in code, not in prompts.** Ownership and validation checks happen in `TodoService` and the repository. The system prompt is guidance only.
- **Tool outputs** are plain text, short and without internal ids or stack traces.
- **Input limits.** Title ≤ 200 characters, notes ≤ 2,000, chat message ≤ 4,000 (checked in the UI and the service).

---

## 10. Delivery plan

| Step | Deliverable | Done when |
|---|---|---|
| 1 | Scaffold `backend/` (uv, layout, settings, container) and `frontend/` (Angular CLI, zoneless, routes) | `uv run pytest` and `ng build` pass |
| 2 | Core todos + weather with unit tests | Core tests green, no infra imports in `core/` (enforced by a simple import-lint test) |
| 3 | Infra adapters (Mongo, Open-Meteo) | Integration tests green against compose Mongo |
| 4 | `/todos` REST routes | API tests green; `curl localhost:2024/todos` works under `langgraph dev` |
| 5 | Deep Agent + tools + prompt | Scripted agent checks in §5.8 pass in `langgraph dev`/Studio |
| 6 | `AgentChatService` + chat panel | Chat streams; reload restores the thread; Stop cancels |
| 7 | Todo store + list/add/open/delete UI | G2 + G4 demoable; agent-added todo appears after the run |
| 8 | `scripts/build-ui.sh` + static hosting (`/app/`) | After the script runs, `langgraph dev` serves the UI at http://localhost:2024/app/; deep links reload correctly; static-hosting tests green |
| 9 | Root Dockerfile + compose + README | `docker compose up` → http://localhost:2024/app/ works end-to-end |

---

## 11. Open questions

| # | Question | Default if unanswered |
|---|---|---|
| Q1 | Production runtime: standalone Agent Server (Postgres + Redis + license, Mongo checkpoints) vs LangSmith Cloud vs our own FastAPI host? | Stay on `langgraph dev` for the MVP; decide before the first shared deployment |
| Q2 | Which Gemini model in production: `gemini-4-hydrogen` (quality) or `gemini-3.6-flash` (cost/latency)? | `google_genai:gemini-4-hydrogen`, `thinking_level=low` |
| Q3 | Home location and units? | `HOME_LOCATION` env var, Fahrenheit |
| Q4 | Should the agent also complete or delete todos from chat? | Not in the MVP; when added, deletion goes behind `interrupt_on` (human approval) |
| Q5 | Is "open" in the todo UX *view details* or *re-open a done item*? | Both: the detail page lets you view and toggle open/done |

---

## 12. References

- Deep Agents (Python): https://docs.langchain.com/oss/python/deepagents/overview · customization: https://docs.langchain.com/oss/python/deepagents/customization
- Agent Server API reference: https://docs.langchain.com/langsmith/server-api-ref
- Custom routes (`http.app`): https://docs.langchain.com/langsmith/custom-routes
- Streaming: https://docs.langchain.com/oss/javascript/langgraph/streaming
- Standalone Agent Server (compose, Mongo checkpointer): https://docs.langchain.com/langsmith/deploy-standalone-server
- Agent Server changelog (Angular SDK guidance): https://docs.langchain.com/langsmith/agent-server-changelog
- Deep Agents models (Gemini suggested models, `thinking_level`): https://docs.langchain.com/oss/python/deepagents/models
- Google GenAI integration: https://docs.langchain.com/oss/python/integrations/providers/google
- Open-Meteo: https://open-meteo.com/en/docs

---

## 13. Implementation notes (v0.2)

What was built, and where it differs from the draft above:

| Area | Notes |
|---|---|
| **Versions** | Python 3.13 (uv), deepagents 0.7.53, langchain 1.7, langgraph 1.3.5, langchain-google-genai 4.6, langgraph-cli 0.5.2 / langgraph-api 0.20.4, PyMongo 4.20 (`AsyncMongoClient`), FastAPI 0.168. Angular 22.3 (zoneless, Vitest), `@langchain/langgraph-sdk` 1.18.3. |
| **Extra tool: `get_today_date`** | The model needs today's date to resolve "tomorrow" or "Friday" into a `due_date`. A tiny tool is simpler and more robust than rewriting the harness system prompt. |
| **Absolute imports in entry modules** | `langgraph dev` loads `graph.py` and `app.py` by file path, so relative imports fail there. Web modules use `casabot.…` absolute imports. |
| **Mongo client per event loop** | The Agent Server can run graph code on more than one event loop. An async Mongo client must not be shared across loops, so `MongoTodoRepository` keeps one client per loop and creates indexes lazily. |
| **Geocoding qualifiers** | Open-Meteo geocoding matches on place name only. "Austin, TX" searches "Austin", then prefers the result whose state or country matches the qualifier (US state abbreviations supported). |
| **`GET /app` redirect** | Besides `/` → `/app/`, a bare `/app` also redirects to `/app/`. |
| **Bundle budget** | The SDK pulls in `@langchain/core` (≈210 kB gzipped initial). The production budget is raised to 1 MB warning / 1.5 MB error, and `p-queue` is listed in `allowedCommonJsDependencies`. Token streaming and lighter SDK entry points are follow-ups. |
| **Mobile layout** | The two panels stack vertically below 800 px instead of using tabs. |
| **Docker** | `node:24-alpine` build stage. The runtime starts `langgraph dev --no-reload` inside the container. |

**Verification done**

- Backend: 36 unit tests (Core, API, static hosting, Open-Meteo parsing, layering rule) plus 1 Mongo integration test, all passing. `ruff` is clean.
- Frontend: `ng build` (production, `/app/` base href) and 6 Vitest unit tests passing.
- End to end, with live Gemini, Open-Meteo and MongoDB: `backend/scripts/smoke_agent.py` passes against both `langgraph dev` and the `docker compose` stack. Adding a todo calls `add_household_todo` once and persists the item, a weather question calls `get_weather_today`, and small talk calls no tools.
- The served UI was checked over HTTP: `/` redirects, `/app/` serves files, deep links fall back to `index.html`, and `/threads` and `/todos` are not shadowed. The Angular service's exact `runs.stream` call was exercised from Node against the live server. Nobody has clicked through the UI in a browser yet.

