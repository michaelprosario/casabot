# casabot

CasaBot is a home assistant: a LangChain **Deep Agent** (Python, Gemini) with an **Angular** UI.

## MVP features
- Have a helpful conversation (replies stream, and the conversation survives a reload)
- Add items to the household todo list from chat
- Answer questions about today's weather (Open-Meteo)
- Look things up on the web with Gemini's built-in Google Search (no extra API key; set `CASABOT_GOOGLE_SEARCH=false` to turn it off)
- Play the latest episode of a podcast from YouTube ("play the latest episode of Wait Wait... Don't Tell Me"): agentFrame says "Playing your requested item" and starts the video. Needs an open agentFrame viewer with its session started; no API key
- Play an artist's music from YouTube ("play music by Sting"): announced and started the same way, using a playlist of the artist's songs (the artist's own playlist when there is one)
- Speak a prompt: tap the mic in the prompt box, talk, then edit or send the text. Nothing is sent automatically (see [Speaking a prompt](#speaking-a-prompt))
- Manage todos in the UI: list, add, open (details and done/open toggle), delete
- Show the agent's output on agentFrame viewers over a WebSocket: every final reply becomes a markdown frame (read aloud; turn off with `FRAMES_MIRROR_REPLIES=false`), the `show_frame` tool adds images, video, audio and podcasts, and any script can push frames

## Speaking a prompt

The mic uses the browser's built-in speech recognition, so there is no API key or extra service to set up.

- **Browsers:** Chrome, Edge, Samsung Internet, Safari 14.1 or later, and Firefox 160 or later on desktop. Where it isn't available (such as Firefox on Android) the mic is hidden and typing works as usual.
- **Privacy:** some browsers send the audio to their maker's speech service to transcribe it. CasaBot never receives or stores audio, only the text.
- **HTTPS:** expect browsers to allow the microphone only over HTTPS or on `localhost`. At `http://<computer's address>:2024` on a phone, the mic will probably say it is blocked.

## agentFrame WebSocket

The backend broadcasts [agentFrame blocks](docs/agentFrameTechSpec.md#5-message-contract) to every connected viewer:

| Route | Purpose |
|---|---|
| `ws://localhost:2024/frames` | Viewers connect here. Server → viewer only, one JSON block per text message, nothing replayed on connect. Browser origins must match `FRAMES_ALLOWED_ORIGIN_REGEX` (default: any localhost port and `*.app.github.dev` Codespaces ports) or be listed in `FRAMES_ALLOWED_ORIGINS`. |
| `POST /frames` | Body = one block or an array. Validated (whole array rejected with `422` if any block is invalid), `id`/`createdAt` filled in, then broadcast. Returns `202 { ids, clients, message }`. |
| `GET /frames/health` | `{ "clients": n }` |

```bash
curl -X POST localhost:2024/frames -H 'content-type: application/json' \
  -d '{"type":"markdown","title":"Hi","text":"Hello from **curl**"}'
```

Run the viewer with `cd agentframe && npm ci && npm start` and open http://localhost:4300 (in Codespaces, the forwarded 4300 URL). `ng serve` proxies `/frames` to the backend on :2024 (`agentframe/proxy.conf.json`), so the page connects to its own origin; this also works behind Codespaces port forwarding. Click **Start session**, then push frames. `?ws=<url>` overrides the socket URL. The hub lives in the server process, so it works with `langgraph dev` and the single-container setup; with several server workers, viewers and pushes must reach the same process.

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
cd backend && uv run pytest                    # unit tests (Core, API incl. /frames WebSocket, static hosting, weather parsing)
cd backend && uv run pytest -m integration     # MongoDB repository (needs Mongo on :27017)
cd backend && uv run python scripts/smoke_agent.py   # end-to-end agent checks (needs a running server + GOOGLE_API_KEY)
cd frontend && npm test                        # Angular unit tests (Vitest)
cd agentframe && npm test                      # theme sync check + Angular unit tests (Vitest)
```

## Layout
- `backend/`: Python (uv). Clean architecture: `core/` (domain, commands/queries, `AppResult`; features `todos`, `weather`, `frames`, `podcasts`, `music`), `infra/` (Mongo, Open-Meteo, YouTube podcast and music lookup, Gemini, WebSocket frame hub, settings), `web/` (Deep Agent + tools, FastAPI custom routes incl. `/frames`, static UI)
- `frontend/`: Angular 22 (standalone, zoneless, signals). `AgentChatService` wraps `@langchain/langgraph-sdk`; assistant replies render as markdown via `MarkdownPipe` (`marked`, sanitized by Angular)
- `agentframe/`: Angular 22 frame viewer, same look as `frontend/`. Both use Angular Material with a dark gold theme from `src/theme/_casabot-theme.scss`; edit it in `frontend/` and copy it to `agentframe/` (a test fails if they differ)
- `scripts/`: UI build scripts, theme sync test
- `Dockerfile`, `docker-compose.yml`: single app image (Angular build + Python backend) plus MongoDB

## Docs
- [startMvp.md](startMvp.md): MVP tech spec (architecture, backend, frontend ↔ agent pattern, Angular UI, static hosting, containers, implementation notes)
- [docs/agentFrameTechSpec.md](docs/agentFrameTechSpec.md): agentFrame tech spec (Angular frame viewer for agent output over WebSocket or pasted JSON, plus a Node mock server). The backend side (§10: `/frames` WebSocket, `POST /frames`, `show_frame` tool) is built. Requirements: [docs/agentFrame.md](docs/agentFrame.md)
- [docs/UxTechPlan.md](docs/UxTechPlan.md): UX plan (built; device checks pending): dark and gold Material Design, mobile-first layout, motion
- [docs/promptByTalkingTechSpec.md](docs/promptByTalkingTechSpec.md): speaking a prompt (built; device checks pending)
- [agents.md](agents.md): architecture rules, tech stack and standards

## Dev tooling
- `.mcp.json` registers the Angular CLI MCP server (`angular-cli`) for Claude Code.
