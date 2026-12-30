import { TestBed } from '@angular/core/testing';

import { AgentChatService } from './agent-chat.service';

const sdk = { create: vi.fn(), getState: vi.fn(), stream: vi.fn() };

/** The service builds its own SDK client, so swap in a fake one. */
function createService(): AgentChatService {
  const chat = TestBed.inject(AgentChatService);
  const client = { threads: { create: sdk.create, getState: sdk.getState }, runs: { stream: sdk.stream } };
  (chat as unknown as { client: unknown }).client = client;
  return chat;
}

describe('AgentChatService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    sdk.create.mockResolvedValue({ thread_id: 't1' });
  });

  it('sends the message with the ID it already shows', async () => {
    sdk.stream.mockImplementation(async function* () {});
    const chat = createService();
    await chat.send('hello');
    const sent = sdk.stream.mock.calls[0][2].input.messages[0];
    expect(sent.id).toBeTruthy();
    expect(chat.messages()[0].id).toBe(sent.id);
  });

  it('does not restore over a conversation started meanwhile', async () => {
    localStorage.setItem('casabot.threadId', 't1');
    let finish!: (state: unknown) => void;
    sdk.getState.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    sdk.stream.mockImplementation(async function* () {});
    const chat = createService();
    const restored = chat.restore();
    await chat.send('new');
    finish({ values: { messages: [{ type: 'human', id: 'old', content: 'old' }] } });
    await restored;
    expect(chat.messages().map((m) => m.content)).toEqual(['new']);
  });
});
