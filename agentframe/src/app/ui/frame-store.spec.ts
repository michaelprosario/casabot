import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { BlockSource, ConnectionStatus, SourceMessage, SpeechService } from '../core/ports';
import { seqIds } from '../core/test-helpers';
import { AGENT_FRAME_CONFIG, BLOCK_SOURCE, ID_GENERATOR, SPEECH_SERVICE } from '../infra/providers';
import { SpeechSettings } from '../infra/speech-settings';
import { ANNOUNCE_MAX_MS, FrameStore } from './frame-store';

class FakeSource implements BlockSource {
  readonly subject = new Subject<SourceMessage>();
  readonly messages = this.subject.asObservable();
  readonly status = signal<ConnectionStatus>('open');
  readonly url = 'ws://test/frames';
  connected = false;
  connect() { this.connected = true; }
  disconnect() { this.connected = false; }
  push(raw: unknown) { this.subject.next({ raw, receivedAt: '2026-01-01T00:00:00Z' }); }
}

class FakeSpeech implements SpeechService {
  readonly speaking = signal(false);
  readonly supported = true;
  spoken: string[][] = [];
  stops = 0;
  unlocked = false;
  unlock() { this.unlocked = true; }
  speak(chunks: string[]) { this.spoken.push(chunks); this.speaking.set(true); }
  stop() { this.stops++; this.speaking.set(false); }
  pause() {}
  resume() {}
}

function setup() {
  localStorage.clear();
  const source = new FakeSource();
  const speech = new FakeSpeech();
  TestBed.configureTestingModule({
    providers: [
      { provide: BLOCK_SOURCE, useValue: source },
      { provide: SPEECH_SERVICE, useValue: speech },
      { provide: ID_GENERATOR, useValue: seqIds() },
      { provide: AGENT_FRAME_CONFIG, useValue: { wsUrl: source.url, maxFrames: 500 } },
    ],
  });
  const store = TestBed.inject(FrameStore);
  return { store, source, speech, settings: TestBed.inject(SpeechSettings) };
}

describe('FrameStore', () => {
  it('connects on creation and turns socket messages into frames', () => {
    const { store, source } = setup();
    expect(source.connected).toBe(true);
    source.push({ id: 'a', type: 'markdown', text: 'Hello' });
    expect(store.current()?.block.id).toBe('a');
    expect(store.position()).toEqual({ index: 0, total: 1 });
  });

  it('does not speak before start, then speaks only the newest frame on start', () => {
    const { store, source, speech } = setup();
    source.push({ id: 'a', type: 'markdown', text: 'First.' });
    source.push({ id: 'b', type: 'markdown', text: 'Second.' });
    expect(speech.spoken).toEqual([]);
    store.start();
    expect(speech.unlocked).toBe(true);
    expect(speech.spoken).toEqual([['Second.']]);
  });

  it('speaks the answer body without speaking the question title', () => {
    const { store, source, speech } = setup();
    store.start();
    source.push({
      id: 'answer',
      type: 'markdown',
      title: 'What is the weather today?',
      text: 'It will be sunny this afternoon.',
    });

    expect(store.current()?.block.title).toBe('What is the weather today?');
    expect(speech.spoken).toEqual([['It will be sunny this afternoon.']]);
  });

  it('stops speech playback on request', () => {
    const { store, source, speech } = setup();
    store.start();
    source.push({ id: 'a', type: 'markdown', text: 'One.' });
    const before = speech.stops;
    store.stopSpeech();
    expect(speech.stops).toBe(before + 1);
  });

  it('speaks shown markdown, badges frames while browsing history, and stops on navigation', () => {
    const { store, source, speech } = setup();
    store.start();
    source.push({ id: 'a', type: 'markdown', text: 'One.' });
    source.push({ id: 'b', type: 'markdown', text: 'Two.' });
    expect(speech.spoken.length).toBe(2);
    store.prev();
    expect(speech.stops).toBeGreaterThan(0);
    source.push({ id: 'c', type: 'markdown', text: 'Three.' });
    expect(store.current()?.block.id).toBe('a');
    expect(store.unseenCount()).toBe(1);
    expect(speech.spoken.length).toBe(2);
    store.jumpToLatest();
    expect(store.current()?.block.id).toBe('c');
    expect(store.unseenCount()).toBe(0);
  });

  it('respects speak:false and mute', () => {
    const { store, source, speech } = setup();
    store.start();
    source.push({ id: 'a', type: 'markdown', text: 'Quiet.', speak: false });
    store.toggleMute();
    source.push({ id: 'b', type: 'markdown', text: 'Muted.' });
    expect(speech.spoken).toEqual([]);
  });

  it('collects invalid messages as rejected', () => {
    const { store, source } = setup();
    source.push({ type: 'image', url: 'javascript:alert(1)' });
    source.subject.next({ raw: 'not json', receivedAt: 'x', invalidJson: true });
    expect(store.rejected().length).toBe(2);
    expect(store.position().total).toBe(0);
  });

  it('imports a batch and speaks only the last shown frame', () => {
    const { store, speech } = setup();
    store.start();
    const summary = store.importJson(
      JSON.stringify([
        { type: 'markdown', text: 'A.' },
        { type: 'markdown', text: 'B.' },
        { type: 'nope' },
      ]),
    );
    expect(summary).toMatchObject({ ok: true, added: 2, rejected: 1 });
    expect(speech.spoken).toEqual([['B.']]);
    expect(store.importJson('{oops').ok).toBe(false);
  });

  describe('autoplay video', () => {
    const video = {
      id: 'v', type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', autoplay: true, announce: 'Playing your requested item',
    };

    it('reads the announcement, then releases the video', () => {
      const { store, source, speech } = setup();
      store.start();
      source.push(video);
      expect(speech.spoken).toEqual([['Playing your requested item.']]);
      expect(store.mediaHeld()).toBe(true);
      speech.speaking.set(false);
      expect(store.mediaHeld()).toBe(false);
    });

    it('releases the video when speech never finishes', () => {
      vi.useFakeTimers();
      try {
        const { store, source } = setup();
        store.start();
        source.push(video);
        vi.advanceTimersByTime(ANNOUNCE_MAX_MS);
        expect(store.mediaHeld()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('plays at once when muted', () => {
      const { store, source, speech } = setup();
      store.start();
      store.toggleMute();
      source.push(video);
      expect(speech.spoken).toEqual([]);
      expect(store.mediaHeld()).toBe(false);
    });

    it('jumps to the video while the user browses older frames', () => {
      const { store, source, speech } = setup();
      store.start();
      source.push({ id: 'a', type: 'markdown', text: 'One.' });
      source.push({ id: 'b', type: 'markdown', text: 'Two.' });
      store.prev();
      source.push(video);
      expect(store.current()?.block.id).toBe('v');
      expect(speech.spoken.at(-1)).toEqual(['Playing your requested item.']);
    });

    it('does not hold media for videos without autoplay', () => {
      const { store, source, speech } = setup();
      store.start();
      source.push({ ...video, autoplay: false });
      expect(speech.spoken).toEqual([]);
      expect(store.mediaHeld()).toBe(false);
    });
  });
});
