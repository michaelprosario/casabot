import { signal } from '@angular/core';
import type { SpeakOptions, SpeechService } from '../core/ports';

const VOICES_WAIT_MS = 1000;

/** Text-to-speech using the browser's built-in `speechSynthesis`. */
export class BrowserSpeechService implements SpeechService {
  private readonly synth: SpeechSynthesis | null;
  readonly supported: boolean;
  private readonly _speaking = signal(false);
  readonly speaking = this._speaking.asReadonly();
  private readonly _paused = signal(false);
  readonly paused = this._paused.asReadonly();
  private readonly _voices = signal<SpeechSynthesisVoice[]>([]);
  readonly voices = this._voices.asReadonly();
  /** Bumped on every speak/stop; utterance callbacks from an old run see a stale token and do nothing. */
  private token = 0;

  constructor(win: (Window & typeof globalThis) | null = typeof window !== 'undefined' ? window : null) {
    this.synth = win && 'speechSynthesis' in win && 'SpeechSynthesisUtterance' in win ? win.speechSynthesis : null;
    this.supported = !!this.synth;
    if (this.synth) {
      this._voices.set(this.synth.getVoices());
      this.synth.addEventListener?.('voiceschanged', () => this._voices.set(this.synth!.getVoices()));
    }
  }

  unlock(): void {
    if (!this.synth) return;
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    this.synth.speak(u);
  }

  speak(chunks: string[], opts: SpeakOptions = {}): void {
    this.stop();
    if (!this.synth || !chunks.length) return;
    const token = this.token;
    const synth = this.synth;
    this._speaking.set(true);

    void this.voicesReady().then(() => {
      if (token !== this.token) return;
      const voice = this.pickVoice(opts.voiceURI);
      let i = 0;
      const next = (): void => {
        if (token !== this.token) return;
        if (i >= chunks.length) {
          this._speaking.set(false);
          return;
        }
        const u = new SpeechSynthesisUtterance(chunks[i++]);
        if (voice) {
          u.voice = voice;
          u.lang = voice.lang;
        }
        u.rate = opts.rate ?? 1;
        u.onend = next;
        u.onerror = (ev) => {
          if (ev.error === 'interrupted' || ev.error === 'canceled') return;
          next();
        };
        synth.speak(u);
      };
      next();
    });
  }

  stop(): void {
    this.token++;
    this._speaking.set(false);
    this._paused.set(false);
    this.synth?.cancel();
  }

  pause(): void {
    if (!this.synth || !this._speaking()) return;
    this.synth.pause();
    this._paused.set(true);
  }

  resume(): void {
    if (!this.synth) return;
    this.synth.resume();
    this._paused.set(false);
  }

  private voicesReady(): Promise<void> {
    if (!this.synth || this.synth.getVoices().length) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        this.synth?.removeEventListener?.('voiceschanged', done);
        resolve();
      };
      const timer = setTimeout(done, VOICES_WAIT_MS);
      this.synth!.addEventListener?.('voiceschanged', done);
    });
  }

  private pickVoice(voiceURI?: string): SpeechSynthesisVoice | null {
    const voices = this.synth?.getVoices() ?? [];
    if (voiceURI) {
      const chosen = voices.find((v) => v.voiceURI === voiceURI);
      if (chosen) return chosen;
    }
    const lang = (typeof navigator !== 'undefined' ? navigator.language : 'en').toLowerCase();
    const primary = lang.split('-')[0]!;
    return (
      voices.find((v) => v.localService && v.lang.toLowerCase() === lang) ??
      voices.find((v) => v.localService && v.lang.toLowerCase().startsWith(primary)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(primary)) ??
      voices.find((v) => v.default) ??
      null
    );
  }
}
