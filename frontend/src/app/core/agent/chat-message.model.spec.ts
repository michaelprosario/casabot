import type { Message } from '@langchain/langgraph-sdk';

import { pendingToolName, textOf, toChatMessages } from './chat-message.model';

describe('chat message mapping', () => {
  it('joins text blocks from multi-part content', () => {
    expect(textOf([{ type: 'text', text: 'Hello ' }, { type: 'thinking', thinking: 'x' }, { type: 'text', text: 'there' }])).toBe(
      'Hello there',
    );
    expect(textOf('plain')).toBe('plain');
    expect(textOf(undefined)).toBe('');
  });

  it('maps human/ai text and hides tool traffic', () => {
    const messages = [
      { id: '1', type: 'human', content: 'Remind me to buy milk' },
      { id: '2', type: 'ai', content: '', tool_calls: [{ id: 't', name: 'add_household_todo', args: {} }] },
      { id: '3', type: 'tool', content: 'Added', tool_call_id: 't' },
      { id: '4', type: 'ai', content: [{ type: 'text', text: 'Added “Buy milk”.' }] },
    ] as Message[];

    expect(toChatMessages(messages)).toEqual([
      { id: '1', role: 'user', content: 'Remind me to buy milk' },
      { id: '4', role: 'assistant', content: 'Added “Buy milk”.' },
    ]);
  });

  it('reports the pending tool of the last AI message', () => {
    const calling = [{ type: 'ai', content: '', tool_calls: [{ id: 't', name: 'get_weather_today', args: {} }] }] as Message[];
    const answered = [{ type: 'ai', content: 'Sunny' }] as Message[];

    expect(pendingToolName(calling)).toBe('get_weather_today');
    expect(pendingToolName(answered)).toBeNull();
  });
});
