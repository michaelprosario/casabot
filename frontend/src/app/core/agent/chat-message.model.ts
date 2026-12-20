import type { Message } from '@langchain/langgraph-sdk';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

/** Joins string content or the `text` blocks of multi-part content (Gemini returns parts). */
export function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) =>
        typeof block === 'string' ? block : block && typeof block === 'object' && 'text' in block ? String(block.text ?? '') : '',
      )
      .join('');
  }
  return '';
}

/**
 * Maps LangGraph messages to UI messages:
 * human → user, ai with text → assistant; tool calls and tool results are hidden.
 */
export function toChatMessages(messages: Message[]): ChatMessage[] {
  const result: ChatMessage[] = [];
  messages.forEach((m, index) => {
    const content = textOf(m.content).trim();
    if (!content) return;
    if (m.type === 'human') {
      result.push({ id: m.id ?? `m${index}`, role: 'user', content });
    } else if (m.type === 'ai') {
      result.push({ id: m.id ?? `m${index}`, role: 'assistant', content });
    }
  });
  return result;
}

/** Name of a tool the last AI message asked for that has no result yet. */
export function pendingToolName(messages: Message[]): string | null {
  const last = messages.at(-1);
  if (last?.type === 'ai' && last.tool_calls?.length) return last.tool_calls[0].name;
  return null;
}
