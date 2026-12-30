import { Injectable, signal } from '@angular/core';

export type SpeechInputError = 'no-speech' | 'blocked' | 'no-microphone' | 'network' | 'other';

/** The parts of the browser's SpeechRecognition used here; TypeScript doesn't ship this type. */
interface Recognizer {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognizerConstructor = new () => Recognizer;

const ERRORS: Partial<Record<string, SpeechInputError>> = {
  'no-speech': 'no-speech',
  'not-allowed': 'blocked',
  'service-not-allowed': 'blocked',
  'audio-capture': 'no-microphone',
  network: 'network',
};

/** Turns one spoken phrase into text. The only code that touches the browser's speech recognition. */
@Injectable({ providedIn: 'root' })
export class SpeechInputService {
  private readonly Recognizer = findRecognizer();
  private recognizer: Recognizer | null = null;

  private readonly _listening = signal(false);
  private readonly _transcript = signal('');
  private readonly _error = signal<SpeechInputError | null>(null);

  readonly supported = this.Recognizer !== undefined;
  readonly listening = this._listening.asReadonly();
  /** Everything heard so far, including unfinished words. */
  readonly transcript = this._transcript.asReadonly();
  readonly error = this._error.asReadonly();

  /** Clears the previous result, then listens. Call it directly from a click: browsers may require one. */
  start(): void {
    this.cancel();
    this._transcript.set('');
    this._error.set(null);
    if (!this.Recognizer) return;

    const recognizer = new this.Recognizer();
    recognizer.continuous = false;
    recognizer.interimResults = true;
    recognizer.lang = navigator.language;
    recognizer.onresult = ({ results }) => {
      // Rebuilt from the whole list, so words are never duplicated.
      this._transcript.set(
        Array.from(results, (result) => result[0].transcript)
          .join('')
          .trim(),
      );
    };
    recognizer.onerror = ({ error }) => {
      if (error !== 'aborted') this._error.set(ERRORS[error] ?? 'other');
    };
    recognizer.onend = () => {
      if (!this._transcript() && !this._error()) this._error.set('no-speech');
      this.release();
    };

    this.recognizer = recognizer;
    this._listening.set(true);
    try {
      recognizer.start();
    } catch {
      this._error.set('other');
      this.release();
    }
  }

  /** Releases the microphone. Words already heard stay in `transcript`. */
  cancel(): void {
    const recognizer = this.recognizer;
    this.release();
    recognizer?.abort();
  }

  /** Forgets the current recognizer, so its late events are ignored. */
  private release(): void {
    if (this.recognizer) {
      this.recognizer.onresult = this.recognizer.onerror = this.recognizer.onend = null;
      this.recognizer = null;
    }
    this._listening.set(false);
  }
}

function findRecognizer(): RecognizerConstructor | undefined {
  const scope = globalThis as {
    SpeechRecognition?: RecognizerConstructor;
    webkitSpeechRecognition?: RecognizerConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}
