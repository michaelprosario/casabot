import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { JsonImportSource } from './infra/json-import-source';
import { AudioView, ImageView, MarkdownView, PodcastView, VideoView } from './ui/block-views';
import { FrameStore } from './ui/frame-store';

const STATUS_LABEL: Record<string, string> = {
  idle: 'idle',
  connecting: 'connecting…',
  open: 'connected',
  reconnecting: 'reconnecting…',
  closed: 'disconnected',
};

@Component({
  selector: 'af-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MarkdownView, ImageView, VideoView, AudioView, PodcastView],
  host: { '(document:keydown)': 'onKey($event)' },
  templateUrl: './app.html',
})
export class App {
  readonly store = inject(FrameStore);
  private readonly importer = inject(JsonImportSource);

  readonly statusLabel = computed(() => STATUS_LABEL[this.store.connection()] ?? this.store.connection());
  readonly importOpen = signal(false);
  readonly diagnosticsOpen = signal(false);
  readonly importMessage = signal('');
  readonly importText = signal('');

  start(): void {
    this.store.start();
  }

  doImport(): void {
    const summary = this.store.importJson(this.importText());
    this.importMessage.set(summary.message);
    if (summary.ok && summary.rejected === 0) {
      this.importText.set('');
      this.importOpen.set(false);
      this.importMessage.set('');
    }
  }

  async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const res = await this.importer.readFile(file);
    if (res.ok) this.importText.set(res.value);
    else this.importMessage.set(res.errors[0]?.message ?? 'Could not read file');
  }

  onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (this.importOpen() || target?.closest('input, textarea, select')) return;
    if (!this.store.started()) return;
    switch (e.key) {
      case 'ArrowLeft': this.store.prev(); break;
      case 'ArrowRight': this.store.next(); break;
      case 'End': this.store.jumpToLatest(); break;
      case ' ': this.store.togglePause(); break;
      case 'r': case 'R': this.store.replay(); break;
      case 'm': case 'M': this.store.toggleMute(); break;
      case 'Escape': case 's': case 'S': this.store.stopSpeech(); break;
      default: return;
    }
    e.preventDefault();
  }
}
