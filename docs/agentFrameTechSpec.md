# agentFrame — Technical Spec (`agentFrameTechSpec.md`)

| | |
|---|---|
| **Status** | v0.1: draft, not yet built |
| **Date** | 2026-12-21 |
| **Scope** | v1: a local Angular SPA that shows an AI agent's output one frame at a time (markdown read aloud, images, video, audio, podcasts), fed by a WebSocket stream or pasted/uploaded JSON, plus a Node mock server |
| **Requirements** | [`agentFrame.md`](agentFrame.md) |
| **Governing docs** | [`../agents.md`](../agents.md) (architecture rules, tech stack, standards) |

---

## 1. Goals and non-goals

### 1.1 Goals (v1)

| # | Capability | Acceptance criteria |
|---|---|---|
| G1 | **Frames from a WebSocket** | Each valid JSON message received on the socket becomes exactly one new frame. The connection reconnects by itself after the server restarts, and the UI shows the connection state. |
| G2 | **Frames from pasted / uploaded JSON** | The user can paste JSON or pick a `.json` file. A single block or an array of blocks is accepted. Each valid block becomes a frame, the same as if it came over the socket. |
| G3 | **Five block types** | `markdown`, `image`, `video` (YouTube, Vimeo, direct video files; `youtube` accepted as an alias), `audio`, `podcast` each render with a dedicated view. |
| G4 | **Follow the newest frame** | When the user is on the newest frame, a new frame becomes the current frame at once. |
| G5 | **Don't pull the user away** | When the user is on an older frame, a new frame does not move them. A "N new" badge appears; clicking it jumps to the newest frame. |
| G6 | **Browse history** | Prev / next buttons (and ← / → keys) move through all frames received in this session. A position indicator shows "frame 4 of 12". |
| G7 | **Read text aloud** | A new `markdown` frame that becomes current is read aloud with the browser's built-in voice (`speechSynthesis`). Navigating away stops it. A replay button and a mute toggle are available. |
| G8 | **Start session gate** | The app opens on a "Start session" screen. The click unlocks audio in the browser; frames that arrive before the click are queued and shown afterwards. |
| G9 | **Test without an agent** | `npm run mock` starts a Node server that streams sample blocks over the WebSocket and accepts `POST /frames` so any script (or agent) can push a block. |
| G10 | **Clean architecture + tests** | Pure TypeScript core (block parsing, frame deck rules, URL parsing, speech text) has unit tests and no Angular/DOM dependencies, following `agents.md`. |

### 1.2 Non-goals (v1)

- No persistence: reloading the page clears the frames. (A `sessionStorage` snapshot is a small follow-up, §11.)
- No authentication or remote hosting. The app and mock server bind to `localhost`.
- No multi-block frames, layouts or slide transitions. One frame = one block.
- No client → server messages (no "ack", no user replies to the agent).
- ~~No wiring to the CasaBot Deep Agent yet.~~ The backend side is now built; see §10.
- No automatic playback of `audio`, `video` or `podcast` frames by default. Only `markdown` is spoken automatically; media starts when the user presses play, except a `video` sent with `autoplay: true`.

---

## 2. Key decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **A separate Angular workspace at `agentframe/`**, not a route in `frontend/`. Same versions as `frontend/` (Angular 22, standalone, zoneless, signals, Vitest). | The requirements ask for its own project. It has a different runtime (no LangGraph, no backend), runs on its own port, and can be shipped or embedded separately. Matching versions keeps tooling and knowledge shared. |
| D2 | **Plain WebSocket** (`ws://localhost:8787/frames`), one JSON block per text message. | Simplest possible push channel; every language an agent might be written in can produce it. No broker to install. |
| D3 | **Validate every message in Core** into a discriminated union `Block`, returning `AppResult<Block>`. Invalid messages never become frames; they are counted and listed in a diagnostics drawer. | Agent output is untrusted and often malformed. Failing per message, with a readable reason, keeps the stream alive and makes agent bugs easy to see. |
| D4 | **Frame deck is a pure Core class**, wrapped by a thin signals store in the UI. | The follow/badge/navigation rules are the heart of the app; keeping them framework-free makes them trivially unit-testable. |
| D5 | **Video and podcast embeds are built from parsed IDs, never from raw URLs.** Only allow-listed hosts get an `<iframe>`; the iframe `src` is constructed by us (`youtube-nocookie.com/embed/{id}`, `player.vimeo.com/video/{id}`, …). | Avoids handing arbitrary URLs to `bypassSecurityTrustResourceUrl`. Anything not recognised falls back to a safe link or `<video>` element. |
| D6 | **Markdown renders with `marked`, sanitized by Angular's `[innerHTML]`** (same approach as `frontend/`'s `MarkdownPipe`). | Proven in this repo, small, no extra sanitizer needed for v1. |
| D7 | **Speech uses `window.speechSynthesis`**, text derived from the markdown token tree (not the HTML), spoken in sentence-sized chunks. | Built in, free, offline-capable. Chunking works around Chrome cutting off long utterances (~15 s) and lets "stop" react quickly. |
| D8 | **Duplicate `id`s are ignored.** A missing `id` is filled with `crypto.randomUUID()`. | Makes reconnect replays and double paste harmless, while not forcing test JSON to carry ids. |
| D9 | **Mock server = Node + `ws`**, in `agentframe/mock-server/`, with an HTTP `POST /frames` endpoint that broadcasts to all clients. | Gives a test stream on day one, and the POST endpoint doubles as a tiny relay so `curl` or a real agent can push frames before a proper integration exists. |

---

## 3. Architecture

### 3.1 System view

```mermaid
graph LR
  subgraph "Node (agentframe/mock-server)"
    MS["mock-server.mjs<br/>ws + http :8787"]
    FX["fixtures/*.json"]
  end
  AGT["Agent / curl / script"]
  subgraph "Browser (agentframe SPA :4300)"
    SRC["Infra: WebSocketBlockSource<br/>JsonImportSource"]
    CORE["Core: parseBlock → AppResult<br/>FrameDeck (follow, unseen, nav)"]
    STORE["UI: FrameStore (signals)"]
    VIEW["UI: FrameViewer + block views"]
    TTS["Infra: BrowserSpeechService"]
  end

  FX --> MS
  AGT -- "POST /frames" --> MS
  MS -- "ws://…/frames (JSON text)" --> SRC
  SRC -- "unknown JSON" --> STORE
  STORE -- "parseBlock / deck.add" --> CORE
  STORE --> VIEW
  STORE -- "speak(current markdown)" --> TTS
```

### 3.2 Layers (frontend, per `agents.md`)

Dependencies point inward: `features` → `infra` → `core`.

| Layer | Folder | Contains | May depend on |
|---|---|---|---|
| **Core** | `src/app/core/` | `Block` types, `parseBlock` / `parseBlocks`, `AppResult`, `FrameDeck`, `videoEmbed` / `podcastEmbed` URL parsers, `toSpeechText`, interfaces `BlockSource`, `SpeechService`, `IdGenerator` | TypeScript + `marked` lexer only (no Angular, no DOM) |
| **Infra** | `src/app/infra/` | `WebSocketBlockSource` (reconnecting socket), `JsonImportSource` (paste / file), `BrowserSpeechService`, `CryptoIdGenerator`, injection tokens and providers | Core, browser APIs, Angular DI |
| **Features (UI)** | `src/app/features/` | `FrameStore` (signals façade over `FrameDeck`), `StartGate`, `FrameViewer`, nav bar, badge, block view components, import dialog, diagnostics drawer | Core types, Infra through DI tokens |

Core services take command/query objects and return `AppResult` where an operation can fail for an expected reason (parsing, adding a frame). Pure helpers (`toSpeechText`, URL parsers) return plain values or `null`.

---

## 4. Repository layout

```
casabot/
├── docs/
│   ├── agentFrame.md              ← requirements
│   └── agentFrameTechSpec.md      ← this spec
└── agentframe/
    ├── package.json               ← scripts: start, build, test, mock, dev
    ├── angular.json               ← dev server port 4300
    ├── tsconfig*.json
    ├── public/
    ├── mock-server/
    │   ├── mock-server.mjs        ← ws + http server
    │   ├── fixtures/
    │   │   └── sample-session.json   ← one block of each type, plus 2 invalid ones
    │   └── mock-server.test.mjs   ← node:test smoke test
    └── src/
        ├── main.ts, index.html, styles.scss
        └── app/
            ├── app.ts, app.config.ts
            ├── core/
            │   ├── results.ts           ← AppResult, ValidationError
            │   ├── block.model.ts       ← Block union, BlockType
            │   ├── parse-block.ts       (+ .spec.ts)
            │   ├── frame-deck.ts        (+ .spec.ts)
            │   ├── embeds.ts            ← video/podcast URL → embed (+ .spec.ts)
            │   ├── speech-text.ts       ← markdown → spoken text chunks (+ .spec.ts)
            │   └── ports.ts             ← BlockSource, SpeechService, IdGenerator
            ├── infra/
            │   ├── websocket-block-source.ts (+ .spec.ts with a fake WebSocket)
            │   ├── json-import-source.ts
            │   ├── browser-speech.service.ts
            │   └── providers.ts         ← provideAgentFrameInfra(config)
            └── features/
                ├── frame-store.ts       (+ .spec.ts)
                ├── start-gate/
                ├── viewer/              ← frame-viewer, nav-bar, new-frame-badge
                ├── blocks/              ← markdown-block, image-block, video-block,
                │                          audio-block, podcast-block
                ├── import/              ← paste / upload dialog
                └── diagnostics/         ← connection status + rejected messages
```

---

## 5. Message contract

### 5.1 Envelope

Every message is a single JSON object (a "block"). Common fields:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | no | Unique per block. Generated if missing. A block whose `id` is already in the deck is ignored. |
| `type` | string | **yes** | One of the types below. Case-insensitive; `youtube` and `vimeo` are aliases of `video`. |
| `title` | string | no | Shown as the frame heading. |
| `createdAt` | ISO-8601 string | no | Shown as a timestamp; defaults to time of receipt. |

Unknown extra fields are ignored (forward compatible). Strings are trimmed; `title` is capped at 200 chars, `text` at 100 000.

### 5.2 Block types

| `type` | Required | Optional | Rendering |
|---|---|---|---|
| `markdown` | `text` | `speak` (bool, default `true`) | Formatted HTML; the body is spoken on arrival unless `speak: false`. An optional title is display-only. |
| `image` | `url` | `alt`, `caption` | `<img>` fit to the frame, `loading="lazy"`, caption below. Broken images show a placeholder with the URL. |
| `video` (`youtube`, `vimeo`) | `url` | `start` (seconds), `autoplay` (bool, default `false`), `announce` (string) | YouTube / Vimeo → privacy-friendly `<iframe>` embed. `.mp4` / `.webm` / `.ogg` → `<video controls>`. Anything else → "Open video" link card. `announce` is shown above the video. With `autoplay`, the viewer jumps to the frame, reads `announce` aloud, then starts the video (at once when muted, after 6 s at most). |
| `audio` | `url` | `artist` | `<audio controls preload="metadata">` with title / artist. |
| `podcast` | `url` | `show`, `episode`, `artworkUrl`, `description` (markdown), `publishedAt` | Episode card: artwork, show, title, description. Direct audio URL → custom player (play/pause, −15 s / +30 s, speed 1×–2×) on an `<audio>` element. Spotify / Apple Podcasts episode URL → their official embed `<iframe>`. Other pages → "Open episode" link card. |

All `url` / `artworkUrl` values must be absolute `http:` or `https:` URLs (`data:image/*` is also allowed for `image`). Other schemes (`javascript:`, `file:` …) fail validation.

### 5.3 Examples

```json
{ "id": "1", "type": "markdown", "title": "Morning summary", "text": "Good morning! **3 todos** are due today." }
{ "id": "2", "type": "image", "url": "https://picsum.photos/800/450", "alt": "Random photo", "caption": "Today's backdrop" }
{ "id": "3", "type": "youtube", "url": "https://youtu.be/dQw4w9WgXcQ", "title": "Optional", "start": 30 }
{ "id": "4", "type": "video", "url": "https://vimeo.com/76979871" }
{ "id": "5", "type": "audio", "url": "https://example.com/chime.mp3", "title": "Chime" }
{ "id": "6", "type": "podcast", "url": "https://example.com/ep42.mp3", "show": "Home Hacks", "title": "Ep 42: Gardening", "artworkUrl": "https://example.com/art.jpg" }
```

### 5.4 Core types

```ts
// core/block.model.ts
interface BlockBase { id: string; title?: string; createdAt: string }
export type Block =
  | (BlockBase & { type: 'markdown'; text: string; speak: boolean })
  | (BlockBase & { type: 'image'; url: string; alt?: string; caption?: string })
  | (BlockBase & { type: 'video'; url: string; start?: number; autoplay?: boolean; announce?: string; embed: VideoEmbed })
  | (BlockBase & { type: 'audio'; url: string; artist?: string })
  | (BlockBase & { type: 'podcast'; url: string; show?: string; episode?: string;
                   artworkUrl?: string; description?: string; publishedAt?: string;
                   embed: PodcastEmbed });

export type VideoEmbed =
  | { kind: 'youtube'; videoId: string }
  | { kind: 'youtube-playlist'; playlistId: string }
  | { kind: 'vimeo'; videoId: string }
  | { kind: 'file' }            // play with <video>
  | { kind: 'link' };           // unknown host: link card only

export type PodcastEmbed =
  | { kind: 'audio' }           // direct enclosure: custom player
  | { kind: 'spotify'; episodeId: string }
  | { kind: 'apple'; path: string }
  | { kind: 'link' };

// core/results.ts — mirrors backend AppResult
export type AppResult<T> =
  | { ok: true; value: T; messages: string[] }
  | { ok: false; errors: ValidationError[]; messages: string[] };
export interface ValidationError { field: string; message: string }
```

The embed is resolved once during parsing, so views stay dumb and the parsing is unit-tested in one place.

### 5.5 Parsing

```ts
// core/parse-block.ts
export interface ParseBlockCommand { raw: unknown; receivedAt: string }
export function parseBlock(cmd: ParseBlockCommand, ids: IdGenerator): AppResult<Block>;

export interface ParseBlocksCommand { json: string; receivedAt: string } // paste / file text
export function parseBlocks(cmd: ParseBlocksCommand, ids: IdGenerator):
  AppResult<{ blocks: Block[]; rejected: RejectedMessage[] }>;
```

- `parseBlocks` fails only when the text is not JSON at all. A JSON array is parsed item by item; valid items are kept, invalid ones land in `rejected` with their index and errors.
- WebSocket text frames that aren't JSON, or are JSON but not a valid block, become `RejectedMessage`s too.

### 5.6 URL recognition (`core/embeds.ts`)

| Host pattern | Result |
|---|---|
| `youtube.com/watch?v=ID`, `youtu.be/ID`, `youtube.com/shorts/ID`, `youtube.com/embed/ID`, `m.youtube.com/…` | `youtube` (ID must match `^[\w-]{11}$`; `t=` / `start=` read into `start` if not given) |
| `youtube.com/playlist?list=ID` | `youtube-playlist` (ID must match `^[\w-]{12,64}$`; a video URL with `&list=` stays that one `youtube` video) |
| `vimeo.com/ID`, `player.vimeo.com/video/ID` | `vimeo` (numeric ID) |
| path ends in `.mp4`, `.webm`, `.ogv`, `.mov` | `file` |
| `open.spotify.com/episode/ID` | `spotify` (podcast only) |
| `podcasts.apple.com/…` | `apple` (podcast only) |
| path ends in `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.wav` (podcast) | `audio` |
| anything else | `link` (podcast with unknown page → `link`; podcast with no extension → try `audio`, show link on `error`) |

Embed `src` templates (built in the view, then passed to `bypassSecurityTrustResourceUrl`):

- YouTube: `https://www.youtube-nocookie.com/embed/{id}?start={s}&rel=0` (plus `&autoplay=1` for `autoplay`)
- YouTube playlist: `https://www.youtube-nocookie.com/embed/videoseries?list={id}&rel=0` (plus `&autoplay=1` for `autoplay`)
- Vimeo: `https://player.vimeo.com/video/{id}?dnt=1#t={s}s` (plus `&autoplay=1` before the `#` for `autoplay`)
- Spotify: `https://open.spotify.com/embed/episode/{id}`
- Apple: `https://embed.podcasts.apple.com{path}`

All iframes get `allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`, `referrerpolicy="strict-origin-when-cross-origin"` and `loading="lazy"`.

---

## 6. Frame deck (Core)

### 6.1 State and rules

```ts
// core/frame-deck.ts
export interface Frame { index: number; block: Block; receivedAt: string; source: 'ws' | 'import' }

export class FrameDeck {
  readonly frames: readonly Frame[];
  readonly currentIndex: number;   // -1 when empty
  readonly unseenCount: number;    // frames after currentIndex that arrived while not following
  get isFollowing(): boolean;      // currentIndex === frames.length - 1 (or empty)

  add(cmd: AddFrameCommand): AppResult<AddFrameOutcome>;   // outcome: 'shown' | 'queued' | 'duplicate'
  goTo(cmd: GoToFrameCommand): AppResult<Frame>;           // clamps, clears unseen it passes
  next(): AppResult<Frame>;
  prev(): AppResult<Frame>;
  jumpToLatest(): AppResult<Frame>;
}
```

Rules (each one a unit test):

1. **Empty deck** + add → frame 0 becomes current, outcome `shown`.
2. **Following** (on the last frame) + add → the new frame becomes current, `shown`.
3. **Not following** + add → current stays, `unseenCount++`, `queued`.
4. Moving forward past unseen frames decreases `unseenCount`; reaching the last frame resets it to 0. `jumpToLatest` resets it to 0.
5. Duplicate `id` → no change, `duplicate`.
6. `next` on the last frame and `prev` on the first fail with a message (buttons are disabled anyway).
7. **Import batches**: adding N blocks from one import behaves like N adds, but the store shows only the last of them (one speech, not N).
8. **Cap**: at most `maxFrames` (default 500). Beyond that the oldest frame is dropped and indexes shift; if the current frame was dropped, current moves to the new first frame.

The deck is immutable-style: each method returns a new snapshot internally, which makes the signals store simple (`deck.set(next)`).

### 6.2 Before "Start session"

Blocks received before the user clicks are added to the deck without speaking. On start, the viewer shows the **newest** frame and speaks it if it is markdown (older queued text frames are not read out in a burst).

---

## 7. Infra

### 7.1 `WebSocketBlockSource`

```ts
export interface BlockSource {
  readonly messages: Observable<SourceMessage>;   // { raw: unknown | string; receivedAt }
  readonly status: Signal<'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'>;
  connect(): void; disconnect(): void;
}
```

- URL from config: default `ws://localhost:8787/frames`, overridable with `?ws=` in the page URL (handy to point at a real agent) or `environment.ts`.
- Text messages are passed through `JSON.parse`; parse failures are emitted as raw strings so Core can reject them with a reason. Binary messages are ignored.
- Reconnect with exponential backoff and jitter: 0.5 s → 1 s → 2 s … capped at 10 s; reset after 30 s of a healthy connection. Reconnect is also attempted on `online` and on tab `visibilitychange` → visible.
- Connects at app start (not at "Start session"), so nothing is missed while the gate is showing.
- Testable with an injected `WebSocket` factory.

### 7.2 `JsonImportSource`

Feeds the same `messages` pipeline from the import dialog: a textarea (paste) and an `<input type="file" accept=".json,application/json">`, plus drag-and-drop of a file onto the viewer. Files over 5 MB are refused. Result summary: "Added 5 frames, 1 rejected (see diagnostics)".

### 7.3 `BrowserSpeechService`

```ts
export interface SpeechService {
  readonly speaking: Signal<boolean>;
  readonly supported: boolean;
  unlock(): void;                       // called from the Start session click
  speak(chunks: string[], opts: { voiceURI?: string; rate?: number }): void; // cancels anything playing
  stop(): void;
}
```

- `unlock()` speaks an empty utterance inside the click handler, which satisfies the browser's user-activation rule.
- Utterances are queued one chunk at a time (on `end` → next chunk); `stop()` sets a cancel token and calls `speechSynthesis.cancel()`.
- Voices load asynchronously: wait for `voiceschanged` (max 1 s) before the first `speak`. Default voice = first local voice matching `navigator.language`; user can pick another in settings (saved in `localStorage`, along with rate and mute).
- Not supported → the speak controls are hidden and a one-time notice appears; everything else works.

### 7.4 Speech text (`core/speech-text.ts`)

`toSpeechText(markdown): string[]` walks the `marked` lexer tokens:

- Keeps headings, paragraphs, list items (prefixed with a pause), blockquotes, table cells (row by row).
- Drops code blocks (says "code sample omitted"), images (says the alt text if any), raw HTML; links read their text, not the URL.
- Splits into chunks at sentence ends, max ~200 characters per chunk.

---

## 8. UI (features)

### 8.1 Screens and layout

```
┌──────────────────────────────────────────────────────────────┐
│ agentFrame    ● connected        [Import] [🔊] [⚙] [⚠ 2]     │  top bar
├──────────────────────────────────────────────────────────────┤
│  Morning summary                              10:42:13  md   │  frame header
│                                                              │
│                 (block view fills this area)                 │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│  [◀ Prev]        frame 4 of 12        [Next ▶]  [3 new ⤓]    │  nav bar
└──────────────────────────────────────────────────────────────┘
```

- **StartGate**: full-screen card with the "Start session" button, connection status and the number of frames already waiting. Click → `speech.unlock()`, `store.start()`.
- **Empty state** (started, no frames): "Waiting for the agent…" with the socket URL and a hint to use Import or `npm run mock`.
- **New-frame badge**: visible only when `unseenCount > 0`; announces via an `aria-live="polite"` region ("3 new frames").
- **Diagnostics drawer** (⚠ count): connection log (last 50 events) and rejected messages with their errors and raw text (truncated to 2 KB).
- **Keyboard**: ← / → prev/next, `End` jump to latest, `Space` pause/resume speech, `R` replay speech, `M` mute. Ignored while typing in the import dialog.
- Responsive: works at 360 px wide; media scales to fit with `aspect-ratio: 16/9` for video.

### 8.2 `FrameStore` (signals façade)

```ts
@Injectable({ providedIn: 'root' })
export class FrameStore {
  readonly started = signal(false);
  readonly current = computed(() => …);          // Frame | null
  readonly position = computed(() => …);         // { index, total }
  readonly unseenCount = computed(() => …);
  readonly canPrev = computed(…); readonly canNext = computed(…);
  readonly rejected = signal<RejectedMessage[]>([]);
  readonly connection = this.source.status;

  start(): void; next(): void; prev(): void; jumpToLatest(): void;
  importJson(text: string): ImportSummary;
}
```

- Subscribes to `BlockSource.messages`, calls `parseBlock`, then `deck.add`.
- One `effect` handles speech: when `current` changes **because a new frame was shown** (outcome `shown`, session started, not muted, block is markdown with `speak`), it calls `speech.speak(toSpeechText(text))`. Any navigation calls `speech.stop()` first. Navigating back to an old text frame does **not** auto-speak; the replay button does.

### 8.3 Block views

One standalone component per type, selected with `@switch (frame.block.type)` in `FrameViewer`. Components take the block via `input.required<…>()` and use `OnPush` (default with zoneless). Media elements are destroyed when the frame changes, so a playing video or podcast stops when the user navigates away.

---

## 9. Mock server

`agentframe/mock-server/mock-server.mjs`, dependency: `ws` (dev dependency of `agentframe`).

| Feature | Behavior |
|---|---|
| WebSocket | `ws://localhost:8787/frames`. On connect, nothing is replayed (keeps behavior like a live agent). |
| Scripted stream | Sends the blocks from `fixtures/sample-session.json` in order, one every `--interval` seconds (default 6), looping with fresh ids when `--loop` is set. Includes one invalid block and one non-JSON message to exercise diagnostics. |
| `POST /frames` | Body = one block or an array. Broadcast as-is to all connected clients (no validation, so invalid input can be tested too). Returns `202 { "clients": n }`. |
| `GET /health` | `200 { "clients": n }` |
| Flags / env | `--port` / `AGENTFRAME_MOCK_PORT` (8787), `--interval`, `--loop`, `--no-script` (relay only), `--fixtures <file>`. Binds `127.0.0.1`. |

Usage:

```bash
cd agentframe
npm run mock                       # scripted samples every 6 s
npm run dev                        # mock + ng serve together (concurrently)
curl -X POST localhost:8787/frames -H 'content-type: application/json' \
  -d '{"type":"markdown","text":"Hello from curl"}'
```

`ng serve` runs on **:4300** so it can run next to `frontend/` (:4200). It proxies `/frames` to the CasaBot backend on :2024 (see §10); to use the mock server instead, open the app with `?ws=ws://localhost:8787/frames`.

---

## 10. Integration with CasaBot (backend built)

The contract is transport-agnostic. The CasaBot backend now does **both** options this section first sketched, plus automatic reply mirroring:

0. **Every final reply becomes a frame** (`web/agent/frame_middleware.py`): a LangChain `after_agent` middleware sends the turn's last assistant message as a `markdown` block, titled with the user's question (max 80 chars). It never fails the run. Setting: `FRAMES_MIRROR_REPLIES` (default `true`). The prompt tells the model not to call `show_frame` just to repeat its answer. A turn that started playback is not mirrored, because the reply frame would replace the player.

1. **Deep Agent tool `show_frame`** (`web/agent/tools.py`): explicit args (`type`, `title`, `text`, `url`, `caption`, `alt`, `start`, `artist`, `show`, `description`, `speak`), mapped to a block and sent through Core. Returns "Frame shown on N viewers." or "Frame not shown: no frame viewer is connected." so the model can tell the user.
2. **Its own `/frames` WebSocket** as an Agent Server custom route (`web/api/frames.py`), plus `POST /frames` (relay for scripts, same shape as the mock server's) and `GET /frames/health`.
3. **Deep Agent tool `play_latest_podcast_episode`**: Core `PodcastService.play_latest` asks the `PodcastDirectory` port for the show's episodes, picks the newest, and sends a `video` block with `autoplay: true` and `announce: "Playing your requested item"`. The adapter, `infra/youtube_podcast_directory.py`, reads the show's podcast playlist (or, without one, search results) from YouTube's public web pages. No API key, but not an official API either: a YouTube page change can break it (page reading lives in `infra/youtube_pages.py`).
4. **Deep Agent tool `play_music_by_artist`**: Core `MusicService.play_artist` asks the `MusicDirectory` port for playlists of the artist's music and sends the best match as the same kind of autoplaying, announced `video` block, with a `youtube.com/playlist?list=…` URL. The adapter, `infra/youtube_music_directory.py`, searches YouTube playlists for "<artist> greatest hits", keeps those naming the artist, and prefers the artist's own channel.

| Layer | Piece | Role |
|---|---|---|
| Core | `core/frames/` | `FrameService.show(ShowFrame)` / `show_many(ShowFrames)` validate blocks against §5 (types + aliases, required fields, http(s)/`data:image` URLs, title/text caps), fill `id` / `createdAt`, publish through the `FramePublisher` port, and return `AppResult`. Arrays are all-or-nothing. |
| Infra | `WebSocketFrameHub` | Implements `FramePublisher`: keeps the connected sockets, sends each block as one JSON text message, drops viewers whose send fails. Publishes from another event loop/thread (agent runs) are handed to the socket's own loop. |
| Web | `/frames` routes, `show_frame` tool | Thin adapters. The socket rejects browser origins not in `FRAMES_ALLOWED_ORIGINS` (close code 1008); clients without an `Origin` header are allowed. |

Differences from the mock server: `POST /frames` validates (invalid input → `422` with field errors, nothing sent), and broadcast messages are normalized (trimmed, unknown fields dropped, `id` / `createdAt` filled in).

The Angular app connects to its own origin by default (`ws(s)://<page host>/frames`); `ng serve` proxies `/frames` to the backend on :2024 (`proxy.conf.json`), which also makes it work behind Codespaces port forwarding. `?ws=` still overrides it. The socket's origin check allows any localhost port and `*.app.github.dev` by default (`FRAMES_ALLOWED_ORIGIN_REGEX`), plus `FRAMES_ALLOWED_ORIGINS`. Limitation: the hub is in-process, so it suits `langgraph dev` and the single app container; a multi-worker deployment would need a shared broker (e.g. Redis pub/sub) behind the same `FramePublisher` port. Serving the built app from the Python backend (like `/app/`) can follow the same pattern as `scripts/build-ui.sh`.

---

## 11. Testing

| Area | Tool | What is covered |
|---|---|---|
| `parse-block` | Vitest | every type, aliases, missing/invalid fields, bad URL schemes, id generation, trimming/caps, array parsing with mixed valid/invalid items, non-JSON text |
| `embeds` | Vitest | table in §5.6 including `t=1m30s` / `start=` parsing and malformed IDs |
| `frame-deck` | Vitest | rules 1–8 in §6.1 |
| `speech-text` | Vitest | headings, lists, links, code blocks, images, chunk sizes |
| `websocket-block-source` | Vitest + fake WebSocket | status transitions, backoff schedule (fake timers), non-JSON passthrough |
| `FrameStore` | Vitest + fake source/speech | follow vs. badge, speak only on `shown`, stop on navigation, nothing spoken before start, only last of an import batch spoken |
| Block views | Vitest (component tests) | correct element per embed kind; iframe `src` built from ID only |
| Mock server | `node:test` | POST broadcasts to a connected client; `/health` |
| Manual | browser | Start gate unlocks speech in Chrome, Firefox, Safari; YouTube/Vimeo embeds play |

`npm test` in `agentframe/` runs the Vitest suite; `npm run test:mock` runs the mock server test.

---

## 12. Implementation plan

1. Scaffold `agentframe/` with `ng new agentframe --standalone --zoneless --style=css --ssr=false`, align versions with `frontend/`, set port 4300, add Vitest config.
2. Core: `results`, `block.model`, `parse-block`, `embeds`, `speech-text`, `frame-deck` with tests.
3. Mock server + fixtures + `npm run mock` / `npm run dev`.
4. Infra: `WebSocketBlockSource`, `JsonImportSource`, `BrowserSpeechService`, providers.
5. UI: `FrameStore`, StartGate, viewer + nav + badge, block views, import dialog, diagnostics drawer, keyboard shortcuts.
6. Manual pass in Chrome / Firefox / Safari; update `README.md` (quick start, layout, docs) per `agents.md` standards.

---

## 13. Risks and open questions

| Item | Notes / proposed answer |
|---|---|
| Browser autoplay rules | Covered by the Start session gate. That click also lets `autoplay` videos start with sound. |
| Speech quality differs by OS/browser | Voice picker + rate setting. If it matters later, swap `BrowserSpeechService` for a cloud TTS adapter behind the same `SpeechService` port. |
| YouTube embeds blocked for some videos (embedding disabled) | Player shows YouTube's own error; we also render an "Open on YouTube" link under every embed. |
| Should media frames autoplay when they arrive? | Only `video` blocks with `autoplay: true` (used for "play the latest episode of …" and "play music by …"). |
| Long sessions / memory | Frame cap (500) and media elements are destroyed when off-screen. |
| Speech when tab is hidden | Chrome may pause `speechSynthesis` in background tabs; acceptable for a local viewer. |
