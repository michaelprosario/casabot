import { Injectable, computed, signal } from '@angular/core';
import { Client, type Message } from '@langchain/langgraph-sdk';

import { ChatMessage, pendingToolName, toChatMessages } from './chat-message.model';

const THREAD_KEY = 'casabot.threadId';
const ASSISTANT_ID = 'casabot';
export const MAX_MESSAGE_LENGTH = 4000;

/**
 * The only place that talks to the LangGraph Agent Server.
 * Exposes conversation state as read-only signals; components never import the SDK.
 */
@Injectable({ providedIn: 'root' })
export class AgentChatService {
  // Same origin: the backend serves the UI, or `ng serve` proxies the API paths.
  private readonly client = new Client({ apiUrl: location.origin });
  private abort?: AbortController;

  private readonly _messages = signal<ChatMessage[]>([]);
  private readonly _threadId = signal<string | null>(localStorage.getItem(THREAD_KEY));
  private readonly _isStreaming = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _activeTool = signal<string | null>(null);
  private readonly _runCompleted = signal(0);

  readonly messages = this._messages.asReadonly();
  readonly isStreaming = this._isStreaming.asReadonly();
  readonly error = this._error.asReadonly();
  readonly activeTool = this._activeTool.asReadonly();
  /** Increments after every finished run; other stores react to it (e.g. reload todos). */
  readonly runCompleted = this._runCompleted.asReadonly();
  readonly hasConversation = computed(() => this._messages().length > 0);

  /** Rehydrates the saved conversation, if any. */
  async restore(): Promise<void> {
    const id = this._threadId();
    if (!id || this.hasConversation()) return; // nothing saved, or already loaded
    try {
      const state = await this.client.threads.getState<{ messages?: Message[] }>(id);
      if (this.hasConversation()) return; // the user started chatting meanwhile
      this._messages.set(toChatMessages(state.values?.messages ?? []));
    } catch {
      if (!this.hasConversation()) this.newConversation(); // thread gone (e.g. dev server restarted)
    }
  }

  async send(text: string): Promise<void> {
    const content = text.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!content || this._isStreaming()) return;

    this._error.set(null);
    this._isStreaming.set(true);
    // The server keeps this ID, so the message stays the same element when the run echoes it back.
    const id = crypto.randomUUID();
    this._messages.update((m) => [...m, { id, role: 'user', content }]);
    const abort = (this.abort = new AbortController());

    try {
      const threadId = await this.ensureThread();
      const stream = this.client.runs.stream(threadId, ASSISTANT_ID, {
        input: { messages: [{ id, role: 'user', content }] },
        streamMode: ['values'],
        onDisconnect: 'cancel',
        signal: abort.signal,
      });

      for await (const chunk of stream) {
        if (chunk.event === 'values') {
          const messages = (chunk.data as { messages?: Message[] }).messages ?? [];
          this._messages.set(toChatMessages(messages));
          this._activeTool.set(pendingToolName(messages));
        } else if (chunk.event === 'error') {
          this._error.set('CasaBot hit a problem answering that. Please try again.');
        }
      }
    } catch {
      if (!abort.signal.aborted) this._error.set('Could not reach CasaBot. Is the backend running?');
    } finally {
      this._isStreaming.set(false);
      this._activeTool.set(null);
      this._runCompleted.update((n) => n + 1);
    }
  }

  stop(): void {
    this.abort?.abort();
  }

  newConversation(): void {
    this.stop();
    localStorage.removeItem(THREAD_KEY);
    this._threadId.set(null);
    this._messages.set([]);
    this._error.set(null);
  }

  private async ensureThread(): Promise<string> {
    const existing = this._threadId();
    if (existing) return existing;
    const thread = await this.client.threads.create();
    localStorage.setItem(THREAD_KEY, thread.thread_id);
    this._threadId.set(thread.thread_id);
    return thread.thread_id;
  }
}
