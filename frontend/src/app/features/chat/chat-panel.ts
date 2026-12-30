import { TextFieldModule } from '@angular/cdk/text-field';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { AgentChatService, MAX_MESSAGE_LENGTH } from '../../core/agent/agent-chat.service';
import { SpeechInputService } from '../../core/speech/speech-input.service';
import { MarkdownPipe } from './markdown.pipe';
import { isNearBottom } from './near-bottom';

const TOOL_LABELS: Record<string, string> = {
  add_household_todo: 'Adding to your todo list…',
  list_household_todos: 'Checking your todo list…',
  get_weather_today: 'Checking today’s weather…',
  get_today_date: 'Checking the date…',
};

@Component({
  selector: 'app-chat-panel',
  imports: [FormsModule, MarkdownPipe, MatButtonModule, MatFormFieldModule, MatIcon, MatInputModule, TextFieldModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel chat" aria-label="Chat with CasaBot">
      <header>
        <h2><mat-icon svgIcon="home" /> <span class="wordmark">CasaBot</span></h2>
        <button type="button" matButton (click)="chat.newConversation()" [disabled]="!chat.hasConversation()">
          <mat-icon svgIcon="add" /> New chat
        </button>
      </header>

      <div class="conversation">
        <ol class="messages" #scroller aria-live="polite" tabindex="0" aria-label="Conversation" (scroll)="onScroll()">
          @for (m of chat.messages(); track m.id) {
            <li
              class="bubble"
              [class.user]="m.role === 'user'"
              [class.assistant]="m.role === 'assistant'"
              [animate.enter]="animateNew() ? 'bubble-enter' : ''"
            >
              <span class="sr-only">{{ m.role === 'user' ? 'You' : 'CasaBot' }}:</span>
              @if (m.role === 'assistant') {
                <div class="md" [innerHTML]="m.content | markdown"></div>
              } @else {
                {{ m.content }}
              }
            </li>
          } @empty {
            <li class="empty">
              <mat-icon class="hero" svgIcon="home" />
              <p>Hi! I can chat, keep your household todo list, and tell you today's weather.</p>
              <div class="suggestions">
                @for (s of suggestions; track s) {
                  <button type="button" matButton="outlined" [style.--i]="$index" (click)="send(s)">{{ s }}</button>
                }
              </div>
            </li>
          }
          @if (chat.isStreaming()) {
            <li class="bubble assistant thinking" animate.enter="bubble-enter">
              <span class="dots" aria-label="CasaBot is thinking" role="img"><i></i><i></i><i></i></span>
              @for (label of toolLabels(); track label) {
                <span class="tool" animate.enter="fade-enter"><mat-icon svgIcon="build" /> {{ label }}</span>
              }
            </li>
          }
        </ol>
        @if (!following()) {
          <button
            type="button"
            matButton="tonal"
            class="jump"
            animate.enter="fade-enter"
            (click)="jumpToLatest()"
          >
            <mat-icon svgIcon="arrow_downward" /> Jump to latest
          </button>
        }
      </div>

      @if (chat.error(); as error) {
        <p class="error" role="alert">{{ error }}</p>
      }

      <form class="composer" (ngSubmit)="send(draft())">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <textarea
            #promptBox
            matInput
            cdkTextareaAutosize
            cdkAutosizeMinRows="1"
            cdkAutosizeMaxRows="6"
            name="message"
            aria-label="Message CasaBot"
            placeholder="Ask CasaBot anything…"
            [maxlength]="maxLength"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
            (keydown.enter)="onEnter($event)"
          ></textarea>
          @if (speech.supported) {
            <!-- stopPropagation: a click in the field would focus the text and open the phone keyboard. -->
            <button
              type="button"
              matIconButton
              matSuffix
              class="mic"
              aria-label="Speak your prompt"
              [disabled]="chat.isStreaming()"
              (click)="$event.stopPropagation(); speak()"
            >
              <mat-icon svgIcon="mic" />
            </button>
          }
        </mat-form-field>
        @if (chat.isStreaming()) {
          <button type="button" class="round stop" aria-label="Stop" (click)="chat.stop()"><mat-icon svgIcon="stop" /></button>
        } @else {
          <button type="submit" class="round send" aria-label="Send" [disabled]="!draft().trim()">
            <mat-icon svgIcon="send" />
          </button>
        }
      </form>
    </section>
  `,
  styleUrl: './chat-panel.css',
})
export class ChatPanel {
  protected readonly chat = inject(AgentChatService);
  protected readonly speech = inject(SpeechInputService);
  protected readonly draft = signal('');
  protected readonly maxLength = MAX_MESSAGE_LENGTH;
  protected readonly suggestions = [
    'Remind me to buy milk',
    'Do I need an umbrella today?',
    'What’s on my todo list?',
  ];

  /** Off until the saved conversation is on screen, so only messages added later animate in. */
  protected readonly animateNew = signal(false);
  /** True while new messages should scroll into view; false once the reader scrolls up. */
  protected readonly following = signal(true);

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly promptBox = viewChild.required<ElementRef<HTMLTextAreaElement>>('promptBox');
  private readonly injector = inject(Injector);
  private speaking = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    let destroyed = false;
    destroyRef.onDestroy(() => (destroyed = true));

    void this.chat.restore().then(() => {
      if (!destroyed) afterNextRender(() => this.animateNew.set(true), { injector: this.injector });
    });

    // Keep the newest message in view, unless the user is reading earlier ones.
    afterRenderEffect(() => {
      this.chat.messages();
      this.chat.isStreaming();
      this.chat.activeTool();
      if (untracked(this.following)) this.scrollToEnd();
    });

    // Also after the panel is shown again or resized (e.g. the phone keyboard opens).
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        if (this.following()) this.scrollToEnd();
      });
      observer.observe(this.scroller().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected onScroll(): void {
    const el = this.scroller().nativeElement;
    if (el.clientHeight > 0) this.following.set(isNearBottom(el)); // 0 while the panel is hidden
  }

  protected jumpToLatest(): void {
    this.following.set(true);
    this.scrollToEnd();
  }

  private scrollToEnd(): void {
    const el = this.scroller().nativeElement;
    el.scrollTop = el.scrollHeight;
  }

  /** Zero or one label; a list so that each new label is a new element and fades in. */
  protected toolLabels(): string[] {
    const tool = this.chat.activeTool();
    return tool ? [TOOL_LABELS[tool] ?? `Using ${tool}…`] : [];
  }

  protected onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey) return; // Shift+Enter → newline
    e.preventDefault();
    this.send(this.draft());
  }

  /** Adds a spoken phrase to the draft. It is never sent automatically: speech can be misheard. */
  protected async speak(): Promise<void> {
    if (this.speaking) return;
    this.speaking = true;
    try {
      this.speech.start(); // before loading the dialog, while the browser still sees the click
      const { openSpeakDialog } = await import('./speak-dialog');
      const text = await openSpeakDialog(this.injector);
      if (!text) return;
      this.draft.update((draft) => {
        const space = !draft || /\s$/.test(draft) ? '' : ' ';
        return (draft + space + text).slice(0, MAX_MESSAGE_LENGTH);
      });
      this.promptBox().nativeElement.focus();
    } finally {
      this.speech.cancel(); // in case the dialog could not be loaded
      this.speaking = false;
    }
  }

  protected send(text: string): void {
    if (!text.trim() || this.chat.isStreaming()) return;
    this.draft.set('');
    this.following.set(true);
    this.animateNew.set(true);
    void this.chat.send(text);
  }
}
