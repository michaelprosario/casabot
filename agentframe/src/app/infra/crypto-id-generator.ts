import type { IdGenerator } from '../core/ports';

export class CryptoIdGenerator implements IdGenerator {
  private n = 0;
  next(): string {
    return globalThis.crypto?.randomUUID?.() ?? `af-${Date.now().toString(36)}-${++this.n}`;
  }
}
