import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AgentChatService } from '../../core/agent/agent-chat.service';
import { ChatMessage } from '../../core/agent/chat-message.model';
import { SpeechInputService } from '../../core/speech/speech-input.service';
import { provideIcons } from '../shared/icons';
import { ChatPanel } from './chat-panel';

describe('ChatPanel', () => {
  it('only animates messages added after the saved conversation is shown', async () => {
    let restored!: () => void;
    const messages = signal<ChatMessage[]>([]);
    const chat = {
      messages,
      isStreaming: signal(false),
      error: signal(null),
      activeTool: signal(null),
      hasConversation: signal(true),
      restore: () => new Promise<void>((resolve) => (restored = resolve)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AgentChatService, useValue: chat }, provideIcons()] });
    const fixture = TestBed.createComponent(ChatPanel);
    const animateNew = () => (fixture.componentInstance as unknown as { animateNew: () => boolean }).animateNew();
    await fixture.whenStable();

    messages.set([{ id: '1', role: 'assistant', content: 'old' }]);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('old');
    expect(animateNew()).toBe(false);

    restored();
    await vi.waitFor(() => expect(animateNew()).toBe(true));
  });

  describe('mic', () => {
    async function render(supported: boolean) {
      const chat = {
        messages: signal<ChatMessage[]>([]),
        isStreaming: signal(false),
        error: signal(null),
        activeTool: signal(null),
        hasConversation: signal(false),
        restore: () => Promise.resolve(),
        send: vi.fn(),
      };
      const speech = {
        supported,
        listening: signal(false),
        transcript: signal(''),
        error: signal(null),
        start: vi.fn(() => speech.listening.set(true)),
        cancel: vi.fn(() => speech.listening.set(false)),
      };
      TestBed.configureTestingModule({
        providers: [
          { provide: AgentChatService, useValue: chat },
          { provide: SpeechInputService, useValue: speech },
          provideIcons(),
        ],
      });
      const fixture = TestBed.createComponent(ChatPanel);
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const mic = () => host.querySelector<HTMLButtonElement>('[aria-label="Speak your prompt"]');
      const textarea = host.querySelector('textarea')!;
      return { fixture, chat, speech, mic, textarea };
    }

    it('is hidden when the browser has no speech recognition', async () => {
      const { mic } = await render(false);
      expect(mic()).toBeNull();
    });

    it('is disabled while CasaBot is replying', async () => {
      const { fixture, chat, mic } = await render(true);
      expect(mic()!.disabled).toBe(false);
      chat.isStreaming.set(true);
      await fixture.whenStable();
      expect(mic()!.disabled).toBe(true);
    });

    it('adds the spoken text to the draft and sends nothing', async () => {
      const { chat, speech, mic, textarea } = await render(true);
      textarea.value = 'Please';
      textarea.dispatchEvent(new Event('input'));

      mic()!.click();
      expect(speech.start).toHaveBeenCalledOnce(); // at once, not after the dialog has loaded
      await vi.waitFor(() => expect(document.querySelector('app-speak-dialog')).not.toBeNull(), 4000);
      speech.transcript.set('buy milk');
      speech.listening.set(false);

      await vi.waitFor(() => expect(textarea.value).toBe('Please buy milk'), 4000);
      expect(chat.send).not.toHaveBeenCalled();
    });
  });
});
