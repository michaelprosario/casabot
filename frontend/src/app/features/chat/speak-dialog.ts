import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, effect, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { SpeechInputError, SpeechInputService } from '../../core/speech/speech-input.service';

const ERROR_MESSAGES: Record<SpeechInputError, string> = {
  'no-speech': 'I didn’t hear anything.',
  blocked: 'The microphone is blocked. Allow it in your browser’s site settings.',
  'no-microphone': 'No microphone was found.',
  network: 'Speech recognition isn’t reachable right now.',
  other: 'Something went wrong.',
};

/** Shows the words as they are heard. The caller starts listening; closing always stops it. */
@Component({
  selector: 'app-speak-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title><span role="status">{{ status() }}</span></h2>
    <mat-dialog-content>
      <div class="mic" [class.listening]="speech.listening()"><mat-icon svgIcon="mic" /></div>
      <!-- Not a live region: a screen reader would talk into the microphone. -->
      <p class="words">
        @if (speech.transcript(); as words) {
          “{{ words }}”
        } @else if (speech.listening()) {
          <span class="hint">Say your prompt</span>
        }
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" matButton #cancel="matButton" mat-dialog-close>Cancel</button>
      @if (speech.error()) {
        <button type="button" matButton (click)="speech.start(); cancel.focus()">Try again</button>
      }
      <button type="button" matButton="filled" [disabled]="!speech.transcript()" (click)="done()">Done</button>
    </mat-dialog-actions>
  `,
  styles: `
    .mic {
      width: 88px; height: 88px; margin: 0.75rem auto 1.25rem; border-radius: 50%;
      display: grid; place-items: center;
      color: var(--mat-sys-on-surface-variant); background: var(--mat-sys-surface-container-highest);
    }
    .mic mat-icon { width: 40px; height: 40px; }
    .mic.listening {
      color: var(--mat-sys-on-primary); background: var(--casa-gold-gradient);
      animation: pulse 1.6s infinite var(--casa-ease);
    }
    @keyframes pulse {
      from { box-shadow: 0 0 0 0 color-mix(in srgb, var(--mat-sys-primary) 45%, transparent); }
      to { box-shadow: 0 0 0 18px transparent; }
    }
    .words { min-height: 3em; margin: 0; text-align: center; overflow-wrap: anywhere; color: var(--mat-sys-on-surface); }
    .hint { color: var(--mat-sys-on-surface-variant); }
  `,
})
export class SpeakDialog {
  protected readonly speech = inject(SpeechInputService);
  private readonly dialogRef = inject<MatDialogRef<SpeakDialog, string>>(MatDialogRef);

  protected readonly status = computed(() => {
    const error = this.speech.error();
    return error ? ERROR_MESSAGES[error] : 'Listening…';
  });

  constructor() {
    const closeWhenHeard = effect(() => {
      if (!this.speech.listening() && this.speech.transcript() && !this.speech.error()) this.done();
    });
    // Stop the effect first, or cancelling would look like the end of a phrase and return its text.
    this.dialogRef.beforeClosed().subscribe(() => {
      closeWhenHeard.destroy();
      this.speech.cancel();
    });
    inject(DestroyRef).onDestroy(() => this.speech.cancel());
  }

  protected done(): void {
    this.dialogRef.close(this.speech.transcript());
  }
}

/** Resolves to the spoken text, or undefined when cancelled. Loaded on demand by the chat panel. */
export function openSpeakDialog(injector: Injector): Promise<string | undefined> {
  const ref = injector.get(MatDialog).open<SpeakDialog, void, string>(SpeakDialog, {
    width: 'min(24rem, 92vw)',
    maxWidth: '92vw',
    autoFocus: 'dialog',
  });
  return firstValueFrom(ref.afterClosed());
}
