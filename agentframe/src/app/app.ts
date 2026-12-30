import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, type MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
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
  imports: [DatePipe, MarkdownView, ImageView, VideoView, AudioView, PodcastView, MatButtonModule, MatDialogModule, MatIcon, MatMenuModule],
  host: { '(document:keydown)': 'onKey($event)' },
  templateUrl: './app.html',
})
export class App {
  readonly store = inject(FrameStore);
  private readonly importer = inject(JsonImportSource);

  readonly statusLabel = computed(() => STATUS_LABEL[this.store.connection()] ?? this.store.connection());
  readonly currentFrames = computed(() => {
    const frame = this.store.current();
    return frame ? [frame] : [];
  });
  /** Which way the last move went, so the new frame slides in from that side. */
  readonly direction = linkedSignal<number, 'forward' | 'back'>({
    source: () => this.store.position().index,
    computation: (index, previous) => (previous && index < previous.source ? 'back' : 'forward'),
  });
  readonly diagnosticsLabel = computed(() => `Diagnostics (${this.store.rejected().length} rejected)`);

  private readonly dialog = inject(MatDialog);
  private readonly importDialog = viewChild.required<TemplateRef<unknown>>('importDialog');
  private importRef: MatDialogRef<unknown> | null = null;
  readonly diagnosticsOpen = signal(false);
  readonly importMessage = signal('');
  readonly importText = signal('');

  start(): void {
    this.store.start();
  }

  openImport(): void {
    if (this.importRef) return;
    this.importMessage.set('');
    this.importRef = this.dialog.open(this.importDialog(), { width: '40rem', maxWidth: '94vw' });
    this.importRef.afterClosed().subscribe(() => (this.importRef = null));
  }

  toggleDiagnostics(): void {
    this.diagnosticsOpen.update((open) => !open);
  }

  doImport(): void {
    const summary = this.store.importJson(this.importText());
    this.importMessage.set(summary.message);
    if (summary.ok && summary.rejected === 0) {
      this.importText.set('');
      this.importRef?.close();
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
    if (this.importRef || target?.closest('input, textarea, select, [role=menu]')) return;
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
