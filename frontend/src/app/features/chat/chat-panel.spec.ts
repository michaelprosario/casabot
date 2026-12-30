import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AgentChatService } from '../../core/agent/agent-chat.service';
import { ChatMessage } from '../../core/agent/chat-message.model';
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
});
