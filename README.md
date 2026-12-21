# casabot

CasaBot is a home assistant: a LangChain **Deep Agent** (Python, Gemini) with an **Angular** UI.

## MVP features
- Have a helpful conversation (replies stream, and the conversation survives a reload)
- Add items to the household todo list from chat
- Answer questions about today's weather (Open-Meteo)
- Look things up on the web with Gemini's built-in Google Search (no extra API key; set `CASABOT_GOOGLE_SEARCH=false` to turn it off)
- Manage todos in the UI: list, add, open (details and done/open toggle), delete

## Quick start (Docker)

```bash
cp .env.example .env        # then set GOOGLE_API_KEY (and HOME_LOCATION)
docker compose up --build
```

Open **http://localhost:2024/app/**. One `app` container serves the UI, the LangGraph Agent Server API and `/todos`. A `mongo` container stores the todos.

## Local development

Prerequisites: Python with [uv](https://docs.astral.sh/uv/), Node 22+, Docker (for MongoDB).

```bash
docker run -d --name casabot-mongo -p 27017:27017 mongo:8   # MongoDB
cd backend && uv sync && uv run langgraph dev --port 2024    # agent + /todos (+ LangGraph Studio)
cd frontend && npm ci && npm start                           # UI with hot reload: http://localhost:4200
```

### Build the UI into the backend
`./scripts/build-ui.sh` (or `scripts/build-ui.ps1` on Windows) builds Angular for production and copies it to `backend/static/app/`. The backend then serves it at http://localhost:2024/app/. Restart `langgraph dev` after the first build so the `/app/` route is mounted.

## Tests

```bash
cd backend && uv run pytest                    # unit tests (Core, API, static hosting, weather parsing)
cd backend && uv run pytest -m integration     # MongoDB repository (needs Mongo on :27017)
cd backend && uv run python scripts/smoke_agent.py   # end-to-end agent checks (needs a running server + GOOGLE_API_KEY)
cd frontend && npm test                        # Angular unit tests (Vitest)
```

## Layout
- `backend/`: Python (uv). Clean architecture: `core/` (domain, commands/queries, `AppResult`), `infra/` (Mongo, Open-Meteo, Gemini, settings), `web/` (Deep Agent + tools, FastAPI custom routes, static UI)
- `frontend/`: Angular 22 (standalone, zoneless, signals). `AgentChatService` wraps `@langchain/langgraph-sdk`; assistant replies render as markdown via `MarkdownPipe` (`marked`, sanitized by Angular)
- `scripts/`: UI build scripts
- `Dockerfile`, `docker-compose.yml`: single app image (Angular build + Python backend) plus MongoDB

## Docs
- [startMvp.md](startMvp.md): MVP tech spec (architecture, backend, frontend ↔ agent pattern, Angular UI, static hosting, containers, implementation notes)
- [docs/agentFrameTechSpec.md](docs/agentFrameTechSpec.md): agentFrame tech spec (Angular frame viewer for agent output over WebSocket or pasted JSON, plus a Node mock server). Draft, not yet built. Requirements: [docs/agentFrame.md](docs/agentFrame.md)
- [agents.md](agents.md): architecture rules, tech stack and standards

## Dev tooling
- `.mcp.json` registers the Angular CLI MCP server (`angular-cli`) for Claude Code.
