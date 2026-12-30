import { TestBed } from '@angular/core/testing';

import { SpeechInputService } from './speech-input.service';

class FakeRecognizer {
  static latest: FakeRecognizer;
  continuous = true;
  interimResults = false;
  lang = '';
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  abort = vi.fn();

  constructor() {
    FakeRecognizer.latest = this;
  }

  hear(...phrases: string[]): void {
    this.onresult?.({ results: phrases.map((transcript) => [{ transcript }]) });
  }
}

describe('SpeechInputService', () => {
  afterEach(() => vi.unstubAllGlobals());

  function started(): { speech: SpeechInputService; recognizer: FakeRecognizer } {
    vi.stubGlobal('SpeechRecognition', FakeRecognizer);
    const speech = TestBed.inject(SpeechInputService);
    speech.start();
    return { speech, recognizer: FakeRecognizer.latest };
  }

  it('is unsupported, and does nothing, without the browser API', () => {
    const speech = TestBed.inject(SpeechInputService);
    expect(speech.supported).toBe(false);
    speech.start();
    expect(speech.listening()).toBe(false);
  });

  it('uses the webkit-prefixed API when that is all there is', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognizer);
    const speech = TestBed.inject(SpeechInputService);
    expect(speech.supported).toBe(true);
    speech.start();
    expect(FakeRecognizer.latest.start).toHaveBeenCalledOnce();
  });

  it('listens for one phrase in the browser language', () => {
    const { speech, recognizer } = started();
    expect(speech.listening()).toBe(true);
    expect(recognizer).toMatchObject({
      continuous: false,
      interimResults: true,
      lang: navigator.language,
    });
  });

  it('shows live words, then the final ones, without duplicates', () => {
    const { speech, recognizer } = started();
    recognizer.hear('remind me');
    recognizer.hear('remind me', ' to buy mi');
    expect(speech.transcript()).toBe('remind me to buy mi');
    recognizer.hear('Remind me to buy milk');
    recognizer.onend?.();
    expect(speech.transcript()).toBe('Remind me to buy milk');
    expect(speech.listening()).toBe(false);
    expect(speech.error()).toBeNull();
  });

  it.each([
    ['no-speech', 'no-speech'],
    ['not-allowed', 'blocked'],
    ['service-not-allowed', 'blocked'],
    ['audio-capture', 'no-microphone'],
    ['network', 'network'],
    ['language-not-supported', 'other'],
  ])('reports %s as %s', (code, expected) => {
    const { speech, recognizer } = started();
    recognizer.onerror?.({ error: code });
    recognizer.onend?.();
    expect(speech.error()).toBe(expected);
    expect(speech.listening()).toBe(false);
  });

  it('reports no-speech when it ends with no text', () => {
    const { speech, recognizer } = started();
    recognizer.onend?.();
    expect(speech.error()).toBe('no-speech');
  });

  it('keeps the words already heard when an error arrives', () => {
    const { speech, recognizer } = started();
    recognizer.hear('buy milk');
    recognizer.onerror?.({ error: 'network' });
    recognizer.onend?.();
    expect(speech.transcript()).toBe('buy milk');
    expect(speech.error()).toBe('network');
  });

  it('reports an error when the browser refuses to start', () => {
    vi.stubGlobal(
      'SpeechRecognition',
      class extends FakeRecognizer {
        override start = vi.fn(() => {
          throw new Error('refused');
        });
      },
    );
    const speech = TestBed.inject(SpeechInputService);
    speech.start();
    expect(speech.error()).toBe('other');
    expect(speech.listening()).toBe(false);
  });

  it('cancel() stops the microphone without reporting an error', () => {
    const { speech, recognizer } = started();
    recognizer.abort.mockImplementation(() => {
      recognizer.onerror?.({ error: 'aborted' });
      recognizer.onend?.();
    });
    speech.cancel();
    expect(recognizer.abort).toHaveBeenCalledOnce();
    expect(speech.listening()).toBe(false);
    expect(speech.error()).toBeNull();
  });

  it('starts afresh and ignores late events from an earlier recognizer', () => {
    const { speech, recognizer: old } = started();
    old.hear('old words');
    speech.start();
    expect(old.abort).toHaveBeenCalledOnce();
    expect(speech.transcript()).toBe('');
    old.hear('late words');
    old.onend?.();
    expect(speech.transcript()).toBe('');
    expect(speech.listening()).toBe(true);
  });
});
