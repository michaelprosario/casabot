import type { Block } from './block.model';
import type { IdGenerator } from './ports';

/** Deterministic ids for tests: gen-1, gen-2 … */
export function seqIds(prefix = 'gen'): IdGenerator {
  let n = 0;
  return { next: () => `${prefix}-${++n}` };
}

export function md(id: string, text = `text ${id}`): Block {
  return { id, type: 'markdown', text, speak: true, createdAt: '2026-01-01T00:00:00Z' };
}
