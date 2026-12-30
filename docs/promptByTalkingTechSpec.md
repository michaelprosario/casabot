# Prompt by Talking: Technical Plan (`promptByTalkingTechSpec.md`)

| | |
|---|---|
| **Status** | Built; checks on real devices pending (§6 by hand, §7 step 1) |
| **Date** | 2026-12-30 |
| **Scope** | A mic button in the CasaBot prompt box (`frontend/`). No backend, agentFrame or dependency changes. |
| **Governing docs** | [`../agents.md`](../agents.md), [`UxTechPlan.md`](UxTechPlan.md) |

## 1. Requirements

| # | Requirement | Done when |
|---|---|---|
| R1 | The prompt box has a mic icon | A mic button sits inside the prompt box, works by touch and keyboard, and is at least 48 × 48 px |
| R2 | A UI opens for speaking a short prompt | Tapping the mic opens a small dialog that is already listening and shows the words as they are heard |
| R3 | Speech becomes text | When the user stops talking, the text is in the prompt box, ready to edit or send |
| R4 | Keep it simple | Browser built-ins only: no new package, API key or endpoint |

**Not in scope:** long dictation, wake words, hands-free conversation, a language picker, saving audio.

## 2. Approach

Use the browser's built-in **Web Speech API** (`SpeechRecognition`). It handles the microphone, the permission prompt and the transcription, and agentFrame already uses the other half of this API to read replies aloud.

| Option | Verdict |
|---|---|
| **Web Speech API** | **Chosen.** Free, frontend only, shows words live. Browser support varies (§5). |
| Record audio and transcribe with Gemini on the backend | Works in more browsers, but needs recording code, an upload endpoint and a paid call per prompt, and shows no live words. This is the fallback if §5 becomes a problem. |
| Run a speech model in the page | A large download and slow on phones. Rejected. |

### Decisions

| # | Decision | Why |
|---|---|---|
| D1 | Put the text in the prompt box; **do not send it automatically** | Speech is misheard, and prompts can change things, such as adding todos. Sending is one more tap. |
| D2 | One phrase per tap (`continuous = false`) | Fits "a small prompt". The browser stops by itself after a pause. |
| D3 | Add to any text already typed, not replace it | Never loses the user's typing. |
| D4 | Hide the mic when the browser has no speech recognition | A button that cannot work is worse than none. Typing is unaffected. |
| D5 | Use the browser's language (`navigator.language`) | A sensible default with no setting. |

## 3. User experience

The mic is an icon button at the right-hand end of the text field, beside the existing Send button. It is disabled while CasaBot is replying.

```
 tap mic ──► Listening ──► pause, or tap Done ──► dialog closes, text in prompt box, box focused
                │
                ├── Cancel / Esc / tap outside ──► dialog closes, prompt box unchanged
                └── nothing heard, or an error ──► message + Try again
```

```
┌──────────────────────────────┐
│ Listening…                   │
│                              │
│            (mic)             │   gold, gently pulsing
│                              │
│  "remind me to buy mi…"      │   live words; "Say your prompt" until then
│                              │
│             Cancel    Done   │   Done is disabled until something is heard
└──────────────────────────────┘
```

| Situation | Browser error code | Message |
|---|---|---|
| Nothing heard | `no-speech`, or ended with no text | I didn't hear anything. |
| Permission refused | `not-allowed`, `service-not-allowed` | The microphone is blocked. Allow it in your browser's site settings. |
| No microphone | `audio-capture` | No microphone was found. |
| Offline or service down | `network` | Speech recognition isn't reachable right now. |
| Anything else | other | Something went wrong. |

`aborted` is ignored: it is what we get when we cancel. If words were already heard when an error arrives, keep them on screen so that Done still works.

**Accessibility:** the button is labelled "Speak your prompt". The status and error line is a polite live region; the live words are not, so a screen reader doesn't talk into the microphone. Material's dialog handles focus and Esc. The pulse follows the existing reduced-motion rule.

## 4. Design

| File (under `frontend/src/app/`) | Change |
|---|---|
| `core/speech/speech-input.service.ts` | **New.** The only code that touches the browser API |
| `features/chat/speak-dialog.ts` | **New.** The dialog in §3 |
| `features/chat/chat-panel.ts` | Add the mic button, open the dialog, put the result in `draft` |
| `features/shared/icons.ts` | Add the `mic` icon (Material Symbols Rounded, like the others) |

```ts
@Injectable({ providedIn: 'root' })
export class SpeechInputService {
  readonly supported: boolean;                 // SpeechRecognition or webkitSpeechRecognition exists
  readonly listening: Signal<boolean>;
  readonly transcript: Signal<string>;         // everything heard so far, including unfinished words
  readonly error: Signal<SpeechInputError | null>;  // our own small union, one per row in §3
  start(): void;                               // clears the previous result, then listens
  cancel(): void;                              // releases the microphone
}
```

How it works:

1. The click handler calls `speech.start()` **directly**, then opens the dialog. The dialog is loaded on demand like `ConfirmDialog`, and waiting for that first could lose the user click that browsers may require.
2. `start()` creates a new recognizer with `continuous = false`, `interimResults = true` and `lang = navigator.language`. Each `onresult` rebuilds `transcript` from the whole results list, so words are never duplicated.
3. When listening ends with text and no error, the dialog closes with that text. **Done** closes it at once with the words heard so far.
4. However the dialog closes, it calls `cancel()`, so the microphone never stays on. Events from an earlier recognizer are ignored.
5. The chat panel joins the text to `draft` with a space, trims it to `MAX_MESSAGE_LENGTH` and focuses the prompt box.

TypeScript already ships the event and error types but not `SpeechRecognition` itself, so the service declares a small interface with just the members it uses.

## 5. Browser support and limits

Support data: MDN, checked 2026-12-30.

| Browser | Works? |
|---|---|
| Chrome, Edge (desktop), Chrome on Android, Samsung Internet | Yes |
| Safari on Mac and iPhone, 14.1 or later | Yes, under the `webkit` prefix |
| Firefox on desktop | Version 160 or later |
| Firefox on Android | No: the mic is hidden |

- **Privacy:** some browsers send the audio to their maker's speech service. CasaBot itself never receives or stores audio, only the text. The README should say so. On-device recognition (`processLocally`) exists, but not in Safari or Chrome on Android, so it is not part of this version.
- **HTTPS:** expect the microphone to need HTTPS or `localhost`. Opening CasaBot from a phone at `http://<computer's address>:2024` will probably show the mic but fail with "blocked". **Check this first**, because phones are where talking is most useful; the fix is serving CasaBot over HTTPS, which is separate work.
- **Background sound:** if agentFrame is reading aloud or playing music nearby, the mic may pick it up. The user can edit the text before sending.
- **Some Chromium-based browsers** expose the API without a working speech service. They show the "isn't reachable" message.

## 6. Tests

Unit tests (Vitest) use a fake recognizer, because a test browser has no real speech service.

| Area | Cases |
|---|---|
| `SpeechInputService` | Unsupported browser; prefixed constructor; live then final words without duplicates; each error row; `cancel()` stops the microphone; late events from an old recognizer ignored |
| `SpeakDialog` | Closes with the text when speech ends; Done returns the words so far; Cancel returns nothing; error shows Try again, which restarts; closing always cancels |
| `ChatPanel` | Mic hidden when unsupported and disabled while replying; text is added to an existing draft; **nothing is sent** |

By hand: Chrome on desktop, Chrome on Android and Safari on iPhone. On each, speak a prompt, refuse permission, stay silent, and cancel midway (the browser's microphone indicator must go off).

## 7. Steps

1. Check speech recognition on a real phone against the address you actually use (§5, HTTPS).
2. Add the service and its tests.
3. Add the icon, dialog and mic button with their tests.
4. Update the README (feature, privacy note, supported browsers), then do the checks by hand.

## 8. Question for you

**Should a spoken prompt be sent as soon as you stop talking?** This plan says no (D1). Sending at once would be more hands-free, but a misheard prompt would go straight to CasaBot. It is a small change to make later.
