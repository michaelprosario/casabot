import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type { RejectedMessage } from '../core/block.model';
import { type Frame, FrameDeck } from '../core/frame-deck';
import { parseBlock, parseBlocks, toRejected } from '../core/parse-block';
import type { SourceMessage } from '../core/ports';
import { toSpeechText } from '../core/speech-text';
import { AGENT_FRAME_CONFIG, BLOCK_SOURCE, ID_GENERATOR, SPEECH_SERVICE } from '../infra/providers';
import { SpeechSettings } from '../infra/speech-settings';

export const REJECTED_MAX = 100;
/** Start the video anyway after this long, in case the browser's speech never reports that it finished. */
export const ANNOUNCE_MAX_MS = 6000;

export interface ImportSummary {
  ok: boolean;
  added: number;
  rejected: number;
  duplicates: number;
  message: string;
}

/** Signals façade over the Core FrameDeck: wires the live source, imports and speech. */
@Injectable({ providedIn: 'root' })
export class FrameStore {
  private readonly source = inject(BLOCK_SOURCE);
  private readonly speech = inject(SPEECH_SERVICE);
  private readonly ids = inject(ID_GENERATOR);
  private readonly settings = inject(SpeechSettings);
  private readonly config = inject(AGENT_FRAME_CONFIG);

  private readonly deck = signal(FrameDeck.empty(this.config.maxFrames));
  readonly started = signal(false);
  readonly rejected = signal<RejectedMessage[]>([]);
  readonly connection = this.source.status;
  readonly connectionLog = this.source.log ?? (() => []);
  readonly wsUrl = this.source.url;
  readonly speechSupported = this.speech.supported;
  readonly speaking = this.speech.speaking;
  readonly muted = this.settings.muted;

  private readonly announcing = signal(false);
  private announceTimer: ReturnType<typeof setTimeout> | undefined;
  /** True while a video's announcement is read aloud; the video starts when this turns false. */
  readonly mediaHeld = computed(() => this.announcing() && this.speech.speaking());

  readonly current = computed<Frame | null>(() => this.deck().current);
  readonly frames = computed(() => this.deck().frames);
  readonly position = computed(() => ({ index: this.deck().currentIndex, total: this.deck().length }));
  readonly unseenCount = computed(() => this.deck().unseenCount);
  readonly canPrev = computed(() => this.deck().currentIndex > 0);
  readonly canNext = computed(() => this.deck().currentIndex < this.deck().length - 1);

  constructor() {
    const sub = this.source.messages.subscribe((m) => this.onMessage(m));
    this.source.connect();
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.source.disconnect();
      this.endAnnouncement();
      this.speech.stop();
    });
  }

  /** Call from the Start click: unlocks audio, shows the newest frame and speaks it. */
  start(): void {
    if (this.started()) return;
    this.speech.unlock();
    this.started.set(true);
    const res = this.deck().jumpToLatest();
    if (res.ok) {
      this.deck.set(res.value.deck);
      this.speakFrame(res.value.frame);
    }
  }

  next(): void {
    this.navigate(this.deck().next());
  }

  prev(): void {
    this.navigate(this.deck().prev());
  }

  goTo(index: number): void {
    this.navigate(this.deck().goTo({ index }));
  }

  jumpToLatest(): void {
    this.navigate(this.deck().jumpToLatest());
  }

  replay(): void {
    const frame = this.current();
    if (frame) this.speakFrame(frame, true);
  }

  toggleMute(): void {
    this.settings.muted.update((m) => !m);
    if (this.settings.muted()) this.speech.stop();
  }

  /** Stops any text-to-speech playback in progress. */
  stopSpeech(): void {
    this.speech.stop();
  }

  togglePause(): void {
    const s = this.speech as typeof this.speech & { paused?: () => boolean };
    if (s.paused?.()) this.speech.resume();
    else this.speech.pause();
  }

  clearRejected(): void {
    this.rejected.set([]);
  }

  importJson(text: string): ImportSummary {
    const receivedAt = new Date().toISOString();
    const parsed = parseBlocks({ json: text, receivedAt }, this.ids);
    if (!parsed.ok) {
      return { ok: false, added: 0, rejected: 0, duplicates: 0, message: parsed.errors[0]?.message ?? 'Invalid JSON' };
    }
    const { blocks, rejected } = parsed.value;
    this.addRejected(...rejected);
    const res = this.deck().addBatch(blocks.map((block) => ({ block, receivedAt, source: 'import' as const })));
    if (!res.ok) return { ok: false, added: 0, rejected: rejected.length, duplicates: 0, message: 'Import failed' };
    this.deck.set(res.value.deck);
    if (res.value.shownFrame) this.speakFrame(res.value.shownFrame);
    const added = res.value.shown + res.value.queued;
    return {
      ok: true,
      added,
      rejected: rejected.length,
      duplicates: res.value.duplicates,
      message: `${added} added, ${rejected.length} rejected, ${res.value.duplicates} duplicate`,
    };
  }

  private onMessage(m: SourceMessage): void {
    const parsed = parseBlock({ raw: m.raw, receivedAt: m.receivedAt, invalidJson: m.invalidJson }, this.ids);
    if (!parsed.ok) {
      this.addRejected(toRejected(m.raw, parsed.errors, m.receivedAt));
      return;
    }
    const res = this.deck().add({ block: parsed.value, receivedAt: m.receivedAt, source: 'ws' });
    if (!res.ok) return;
    this.deck.set(res.value.deck);
    if (res.value.outcome === 'shown' && res.value.frame) this.speakFrame(res.value.frame);
    else if (res.value.outcome === 'queued' && parsed.value.type === 'video' && parsed.value.autoplay) {
      // The user asked for this to play now, so show it even while they browse older frames.
      this.jumpToLatest();
      const frame = this.current();
      if (frame) this.speakFrame(frame);
    }
  }

  private navigate(res: ReturnType<FrameDeck['goTo']>): void {
    if (!res.ok) return;
    this.endAnnouncement();
    this.speech.stop();
    this.deck.set(res.value.deck);
  }

  private speakFrame(frame: Frame, force = false): void {
    this.endAnnouncement();
    if (!this.started() || this.settings.muted()) return;
    const b = frame.block;
    if (b.type === 'video' && b.autoplay && b.announce) {
      this.announcing.set(true);
      this.announceTimer = setTimeout(() => this.endAnnouncement(), ANNOUNCE_MAX_MS);
      this.say(b.announce);
      return;
    }
    if (b.type !== 'markdown' || (!b.speak && !force)) {
      this.speech.stop();
      return;
    }
    this.say(b.text);
  }

  private say(markdown: string): void {
    this.speech.speak(toSpeechText(markdown), { voiceURI: this.settings.voiceURI(), rate: this.settings.rate() });
  }

  private endAnnouncement(): void {
    clearTimeout(this.announceTimer);
    this.announcing.set(false);
  }

  private addRejected(...items: RejectedMessage[]): void {
    if (items.length) this.rejected.update((list) => [...list, ...items].slice(-REJECTED_MAX));
  }
}
