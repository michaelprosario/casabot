import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AgentChatService, MAX_MESSAGE_LENGTH } from '../../core/agent/agent-chat.service';
import { MarkdownPipe } from './markdown.pipe';

const TOOL_LABELS: Record<string, string> = {
  add_household_todo: 'Adding to your todo list…',
  list_household_todos: 'Checking your todo list…',
  get_weather_today: 'Checking today’s weather…',
  get_today_date: 'Checking the date…',
};

@Component({
  selector: 'app-chat-panel',
  imports: [FormsModule, MarkdownPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel chat" aria-label="Chat with CasaBot">
      <header class="panel-header">
        <h1>🏡 CasaBot</h1>
        <button type="button" class="ghost" (click)="chat.newConversation()" [disabled]="!chat.hasConversation()">
          New chat
        </button>
      </header>

      <ol class="messages" #scroller aria-live="polite">
        @for (m of chat.messages(); track m.id) {
          <li class="bubble" [class.user]="m.role === 'user'" [class.assistant]="m.role === 'assistant'">
            <span class="sr-only">{{ m.role === 'user' ? 'You' : 'CasaBot' }}:</span>
            @if (m.role === 'assistant') {
              <div class="md" [innerHTML]="m.content | markdown"></div>
            } @else {
              {{ m.content }}
            }
          </li>
        } @empty {
          <li class="empty">
            <p>Hi! I can chat, keep your household todo list, and tell you today's weather.</p>
            <div class="suggestions">
              @for (s of suggestions; track s) {
                <button type="button" class="chip" (click)="send(s)">{{ s }}</button>
              }
            </div>
          </li>
        }
        @if (chat.isStreaming()) {
          <li class="bubble assistant thinking">
            @if (toolLabel(); as label) {
              <span class="tool-chip">🔧 {{ label }}</span>
            } @else {
              <span class="dots" aria-label="CasaBot is thinking"><i></i><i></i><i></i></span>
            }
          </li>
        }
      </ol>

      @if (chat.error(); as error) {
        <p class="error" role="alert">{{ error }}</p>
      }

      <form class="composer" (ngSubmit)="send(draft())">
        <label for="chat-input" class="sr-only">Message CasaBot</label>
        <textarea
          id="chat-input"
          name="message"
          rows="2"
          placeholder="Ask CasaBot anything…"
          [maxlength]="maxLength"
          [ngModel]="draft()"
          (ngModelChange)="draft.set($event)"
          (keydown.enter)="onEnter($event)"
        ></textarea>
        @if (chat.isStreaming()) {
          <button type="button" class="secondary" (click)="chat.stop()">Stop</button>
        } @else {
          <button type="submit" [disabled]="!draft().trim()">Send</button>
        }
      </form>
    </section>
  `,
})
export class ChatPanel {
  protected readonly chat = inject(AgentChatService);
  protected readonly draft = signal('');
  protected readonly maxLength = MAX_MESSAGE_LENGTH;
  protected readonly suggestions = [
    'Remind me to buy milk',
    'Do I need an umbrella today?',
    'What’s on my todo list?',
  ];

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  constructor() {
    void this.chat.restore();
    // Keep the newest message in view.
    afterRenderEffect(() => {
      this.chat.messages();
      this.chat.isStreaming();
      const el = this.scroller().nativeElement;
      el.scrollTop = el.scrollHeight;
    });
  }

  protected toolLabel(): string | null {
    const tool = this.chat.activeTool();
    return tool ? (TOOL_LABELS[tool] ?? `Using ${tool}…`) : null;
  }

  protected onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey) return; // Shift+Enter → newline
    e.preventDefault();
    this.send(this.draft());
  }

  protected send(text: string): void {
    if (!text.trim() || this.chat.isStreaming()) return;
    this.draft.set('');
    void this.chat.send(text);
  }
}
